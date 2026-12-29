import { TODAY, type SunDay } from "../../world/life/prayer";

/**
 * The tables set out by some of the mosques for whoever's near at sunset: where one can stand, who sits
 * where, and what goes on at them hour by hour. (Sums only: Iftar.ts puts them there.)
 */
/** a table's length and depth, how far out its benches' middles are, how high they are to sit on, and how high it is itself, m */
export const TABLE = { long: 3.3, deep: 0.76, bench: 0.82, seat: 0.45, top: 0.75 } as const;
/** the ground it wants, half its length and half its depth, m: with room to get in behind the benches */
export const ROOM = { u: 2.35, v: 1.75 } as const;
/** getting up from one, the player steps back this far over it, m: clear of the bench, within the room it was given */
export const BACK = 0.78;
/** where people sit along a bench, m from its middle */
export const PLACES = [-1.14, -0.38, 0.38, 1.14] as const;

/** About three mosques in five set tables out, the same ones every night. */
export const setsTables = (x: number, z: number): boolean => { const s = Math.sin(Math.round(x) * 12.9898 + Math.round(z) * 4.1414) * 43758.5453; return s - Math.floor(s) < 0.6; };

export interface TableSpot { x: number; z: number; /** its long side's along (cos yaw, −sin yaw) */ yaw: number }
export interface GroundAsk {
  /** how far (x, z) is from anything solid, m */
  gap(x: number, z: number): number;
  height(x: number, z: number): number | null;
  /** on a road, or where a car's parked */
  taken(x: number, z: number): boolean;
}
/**
 * A place for a table by a mosque's door: level, clear all round and out of the way of the door, or null. The
 * door's step at (x, z), `heading` in; the nearest that'll do to one side of it or the other, along the wall or out from it.
 */
export function tableAt(door: { x: number; z: number; heading: number }, g: GroundAsk, not: readonly TableSpot[] = []): TableSpot | null {
  const nx = -Math.sin(door.heading), nz = -Math.cos(door.heading), ux = -nz, uz = nx, y0 = g.height(door.x + nx * 1.5, door.z + nz * 1.5);
  if (y0 === null) return null;
  for (const out of [2.6, 3.6, 4.8, 6.2, 8, 10]) for (const side of [4.4, 5.6, 7.2, 9, 11.5, 14]) for (const s of [1, -1]) for (const turn of [0, 1]) {
    // (the way straight out of the door's left free)
    if (side - (turn ? ROOM.v : ROOM.u) < 1.7) continue;
    const x = door.x + nx * out + ux * side * s, z = door.z + nz * out + uz * side * s, ax = turn ? nx : ux, az = turn ? nz : uz;
    if (not.some(q => Math.hypot(q.x - x, q.z - z) < 5.4)) continue;
    let lo = Infinity, hi = -Infinity, ok = true;
    for (let u = -ROOM.u; ok && u <= ROOM.u + 0.01; u += ROOM.u / 3) for (let v = -ROOM.v; v <= ROOM.v + 0.01; v += ROOM.v / 2) {
      const px = x + ax * u - az * v, pz = z + az * u + ax * v;
      if (g.taken(px, pz) || g.gap(px, pz) < 0.3) { ok = false; break; }
      const y = g.height(px, pz);
      if (y === null || Math.abs(y - y0) > 0.7) { ok = false; break; }
      lo = Math.min(lo, y); hi = Math.max(hi, y);
      if (hi - lo > 0.1) { ok = false; break; }
    }
    if (ok) return { x, z, yaw: Math.atan2(-az, ax) };
  }
  return null;
}

/** A place on a bench: where, and facing over the table. */
export function seatOf(t: TableSpot, i: number): { x: number; z: number; yaw: number } {
  const side = i % 2 ? 1 : -1, u = PLACES[Math.floor(i / 2) % 4]!, c = Math.cos(t.yaw), s = Math.sin(t.yaw), v = side * TABLE.bench;
  return { x: t.x + u * c + v * s, z: t.z - u * s + v * c, yaw: t.yaw + (side > 0 ? Math.PI : 0) };
}

/** The way out from a place, between the bench and the table to the nearer end: whoever's nearest it first (`turn`). */
export function outOf(t: TableSpot, i: number): { x: number; z: number; turn: number } {
  const side = i % 2 ? 1 : -1, at = PLACES[Math.floor(i / 2) % 4]!, u = Math.sign(at) * (TABLE.long / 2 + 0.85), c = Math.cos(t.yaw), s = Math.sin(t.yaw), v = side * 0.6;
  return { x: t.x + u * c + v * s, z: t.z - u * s + v * c, turn: Math.abs(at) > 0.7 ? 0 : 1 };
}

export type Stage = "away" | "laid" | "waiting" | "eating" | "after";
/**
 * What's going on at them. An hour and a half before sunset they're laid; people come and sit in the last
 * half hour and wait with the food before them; at the call they break their fast, dates and water first; then
 * they go in to pray. The table stands a while after. `secs`: how many real seconds the game's hour takes.
 */
export function stageAt(hour: number, secs: number, day: Pick<SunDay, "times"> = TODAY): Stage {
  const m = day.times.maghrib, since = hour - m, come = Math.max(0.45, 60 / secs), eat = Math.max(0.12, Math.min(0.5, 55 / secs));
  if (since < -Math.max(1.5, come + 0.3) || since > 1.6) return "away";
  return since < -come ? "laid" : since < 0 ? "waiting" : since < eat ? "eating" : "after";
}
/** how many of `places` are taken by now: they come one after another till a few minutes before the call */
export function seated(hour: number, secs: number, places: number, day: Pick<SunDay, "times"> = TODAY): number {
  const st = stageAt(hour, secs, day);
  if (st === "eating") return places;
  if (st !== "waiting") return 0;
  const come = Math.max(0.45, 60 / secs), t = 1 - (day.times.maghrib - hour) / come;
  return Math.min(places, Math.floor(1 + t / 0.7 * places));
}

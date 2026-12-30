/**
 * Who's where at Al-Bariq, and when: the guards at the gate and on the towers, the pairs that walk the fence, ground crew by the
 * aircraft, pilots on their way to them, a squad drilling on the parade ground, men at prayer when it's time, others at their work.
 * In the plan's metres (layout.ts), kept off the stands and off the ways aircraft taxi. Pure.
 */
import { BASE, BATTERY, GATE, PLOTS, SHADES, SHELTERS, TOWERS, type P2 } from "./layout";
import { FIRE, fireAt } from "./firing";
import type { RifleId } from "./Rifle";

export type Doing = "guard" | "walk" | "work" | "talk" | "drill" | "pray" | "shoot";
export interface Post {
  id: string; u: number; v: number; /** the way he faces, in the plan (0: towards +v) */ turn: number;
  dress: "soldier" | "pilot" | "groundCrew"; does: Doing;
  /** how high he stands over the ground there, m */ up?: number;
  rifle?: RifleId; /** slung on his back */ slung?: true;
  /** there and back along these, and how long he stops at each end, s */ way?: P2[]; stop?: number;
  /** who he walks or talks with: they're there together or not at all */ with?: string;
  /** when he's there: from and to, h (some have two turns) */ hours?: readonly (readonly [number, number])[];
  /** somebody who speaks to whoever comes: at the gate, or anywhere */ greets?: "gate" | "word";
  /** which of the squad, or of the rows, he is */ n?: number;
}
const PI = Math.PI, plot = (id: string) => PLOTS.find(p => p.id === id)!;
/** a point given about a thing's middle (its front to +z), in the plan */
export const from = (o: { u: number; v: number; turn: number }, x: number, z: number): P2 => { const c = Math.cos(o.turn), s = Math.sin(o.turn); return [o.u + x * c + z * s, o.v - x * s + z * c]; };
const DAY = [[6.5, 18.5]] as const, WORK = [[7, 17.5]] as const;

/** how far a man with his rifle up is turned from what he aims at, the left shoulder to it, rad */
export const BLADED = 0.62;

/** a pair walking side by side */
function pair(id: string, rifle: RifleId, way: P2[], stop = 9, hours?: Post["hours"], dress: Post["dress"] = "soldier"): Post[] {
  const [a, b] = way as [P2, P2], L = Math.hypot(b[0] - a[0], b[1] - a[1]), nu = (b[1] - a[1]) / L * 0.45, nv = -(b[0] - a[0]) / L * 0.45, turn = Math.atan2(b[0] - a[0], b[1] - a[1]);
  return [1, -1].map((s, i): Post => ({ id: `${id}${i ? "b" : "a"}`, u: a[0] + nu * s, v: a[1] + nv * s, turn, dress, does: "walk", ...(dress === "soldier" ? { rifle } : null), way: way.map(p => [p[0] + nu * s, p[1] + nv * s]), stop, with: `${id}${i ? "a" : "b"}`, ...(hours ? { hours } : null), greets: "word" }));
}
/** two (or three) stood talking, `r` apart */
function talk(id: string, u: number, v: number, dress: Post["dress"], n = 2, hours?: Post["hours"], r = 0.62, a0 = 0): Post[] {
  return Array.from({ length: n }, (_, i): Post => { const a = a0 + i * 2 * PI / n; return { id: `${id}${"abc"[i]}`, u: u + Math.sin(a) * r, v: v + Math.cos(a) * r, turn: a + PI, dress, does: "talk", with: `${id}${"abc"[(i + 1) % n]}`, ...(hours ? { hours } : null), greets: "word" }; });
}

/** the way to Makkah from here, as a heading in the world (x east, z south: south-west, 222° round from north) */
export const QIBLA = Math.atan2(Math.sin(222 * PI / 180), -Math.cos(222 * PI / 180));

// ---- the drill -------------------------------------------------------------------------------------------
/** once round the ground, m, its corners cut round */
const RECT = { u: 46, v: 15, dv: -8 } as const, ROUND = 4 * (RECT.u + RECT.v);
/** where the squad's `n`th man is when its front has marched `s` m: two files, four ranks, once round and round again */
export function squadAt(n: number, s: number): [u: number, v: number, turn: number] {
  const p = plot("parade"), file = (n % 2) - 0.5, back = Math.floor(n / 2) * 1.5, U = RECT.u - file * 0.95, V = RECT.v - file * 0.95, per = 4 * (U + V);
  // (each file keeps abreast of the other: it goes round its own rectangle in the same time)
  let q = ((((s - back) / ROUND) % 1) + 1) % 1 * per; const u = p.u, v = p.v + RECT.dv;
  if (q < 2 * U) return [u - U + q, v + V, PI / 2]; q -= 2 * U;
  if (q < 2 * V) return [u + U, v + V - q, PI]; q -= 2 * V;
  if (q < 2 * U) return [u + U - q, v - V, -PI / 2]; q -= 2 * U;
  return [u - U, v - V + q, 0];
}

export const POSTS: Post[] = (() => {
  const out: Post[] = [], g = GATE, add = (...p: Post[]) => out.push(...p);
  // ---- the gate: a man either side of the road before the roof, one by the guard house, a sentry behind each lot of sandbags ----
  add({ id: "gate1", u: g.u + 5.7, v: g.v + 1.2, turn: 0.12, dress: "soldier", does: "guard", rifle: "m4a1", with: "gate2", greets: "gate" }, { id: "gate2", u: g.u - 5.7, v: g.v + 1.2, turn: -0.12, dress: "soldier", does: "guard", rifle: "m4a1", with: "gate1", greets: "word" },
    { id: "gate3", u: g.u + 9.8, v: g.v + 5.9, turn: 0, dress: "soldier", does: "guard", rifle: "m4a1", with: "gate4" }, { id: "gate4", u: g.u - 9.8, v: g.v + 5.9, turn: 0, dress: "soldier", does: "guard", rifle: "m4a1", with: "gate3", hours: [[18, 30]] },
    { id: "gate5", u: g.u + 9.3, v: g.v - 12.5, turn: -PI / 2, dress: "soldier", does: "guard", rifle: "m4a1", slung: true, greets: "word" });
  // ---- the watchtowers, one to each (its floor's 6.72 m up) ----
  TOWERS.forEach(([u, v], i) => { const iu = Math.abs(u) > 1900 ? Math.sign(u) * 1963 : u, iv = Math.abs(v) > 1200 ? Math.sign(v) * 1213 : v, turn = Math.atan2(Math.abs(u) > 1900 ? u : 0, Math.abs(v) > 1200 ? v * 1.6 : 0); add({ id: `tower${i + 1}`, u: iu + Math.sin(turn) * 0.75, v: iv + Math.cos(turn) * 0.75, turn, up: 6.72, dress: "soldier", does: "guard", rifle: "ak47" }); });
  // ---- the pairs that walk about, and those along the fence ----
  add(...pair("patrol1", "m4a1", [[g.u - 14, 1194.5], [g.u - 84, 1194.5]]), ...pair("patrol2", "m4a1", [[-330, -250], [-110, -250]], 14), ...pair("patrol3", "m4a1", [[-640, 309], [-530, 309]], 12), ...pair("patrol4", "m4a1", [[1137.5, 700], [1137.5, 860]], 12),
    ...pair("fence1", "ak47", [[g.u + 20, 1195], [-575, 1195]]), ...pair("fence2", "ak47", [[-1945, -320], [-1945, -120]]), ...pair("fence3", "ak47", [[1945, 470], [1945, 640]]), ...pair("fence4", "ak47", [[-340, -1195], [-140, -1195]]), ...pair("fence5", "ak47", [[1945, 1010], [1945, 1170]]));
  // ---- the fighters' apron: between one bay and the next, by the carts and the chests ----
  for (const [i, x, z, t, h] of [[1, 1.7, 3.2, -PI / 2, DAY], [2, -1.7, 5.1, PI / 2, DAY], [4, 1.7, 4.6, -PI / 2, DAY], [5, -1.75, 3.4, PI / 2, [[0, 24]]], [7, 1.7, 3.4, -PI / 2, DAY], [8, 1.7, 5, -PI / 2, DAY], [9, -1.7, 3.3, PI / 2, DAY], [10, 1.8, 5.1, -PI / 2, [[0, 24]]], [11, 1.7, 3.3, -PI / 2, DAY]] as const)
    add({ id: `line${i}`, u: SHADES.u0 + i * SHADES.pitch + x, v: SHADES.v + z, turn: t, dress: "groundCrew", does: "work", hours: h, greets: "word" });
  add(...talk("line", SHADES.u0 + 3 * SHADES.pitch + 1.9, SHADES.v + 8.6, "groundCrew", 2, DAY), ...talk("wing", SHADES.u0 + 6 * SHADES.pitch, SHADES.v + 9.4, "groundCrew", 3, DAY));
  // ---- pilots: on their way from the squadron to the line and back; by it, talking a flight over ----
  add(...pair("pilots1", "m4a1", [[-196, -142], [-196, -252]], 26, [[5.5, 23]], "pilot"), ...pair("pilots2", "m4a1", [[-96, -254], [-138, -144]], 32, [[6, 20]], "pilot"), ...talk("crews", -222, -249, "pilot", 3, [[6, 21]]));
  // ---- before the open shelters' jets ----
  for (const s of SHELTERS) if (s.open) { const n = +s.name.slice(1), a = from(s, 3.0, -6.6), b = from(s, -8.1, -15); add({ id: `${s.name}a`, u: a[0], v: a[1], turn: s.turn + PI + 0.25, dress: "groundCrew", does: "work", hours: n % 3 ? DAY : [[0, 24]], greets: "word" }); if (n % 2 === 0) add({ id: `${s.name}b`, u: b[0], v: b[1], turn: s.turn + PI / 2, dress: "groundCrew", does: "work", hours: DAY }); }
  // ---- the hangar, and the heavies' apron ----
  add(...talk("hangar", 547, -150, "groundCrew", 2, WORK), { id: "hangar1", u: 530.5, v: -151, turn: 0.4, dress: "groundCrew", does: "work", hours: WORK, greets: "word" }, ...talk("heavy", 676, -357, "groundCrew", 2, DAY));
  // ---- headquarters' door ----
  { const h = plot("headquarters"); for (const s of [1, -1]) { const p = from(h, s * 5.4, h.d / 2 + 8.6); add({ id: `door${s > 0 ? 1 : 2}`, u: p[0], v: p[1], turn: h.turn, dress: "soldier", does: "guard", rifle: "m4a1", with: `door${s > 0 ? 2 : 1}`, hours: [[5.5, 22]], greets: "word" }); } }
  // ---- the weapons store: two at its gate, two at the racks ----
  add({ id: "store1", u: 1139, v: 553, turn: -PI / 2, dress: "soldier", does: "guard", rifle: "ak47", with: "store2", greets: "word" }, { id: "store2", u: 1139, v: 567, turn: -PI / 2, dress: "soldier", does: "guard", rifle: "ak47", with: "store1" }, ...talk("racks", 1368, 874, "groundCrew", 2, WORK), ...talk("racks2", 1400, 806, "groundCrew", 2, WORK));
  // ---- each launcher's place, and the radar's: a man with a rifle on his back, and one of its crew ----
  for (const b of BATTERY) { const p = from(b, 4.5, 15.5), q = from(b, -3.4, 13.5); add({ id: `${b.name}a`, u: p[0], v: p[1], turn: b.turn, dress: "soldier", does: "guard", rifle: "ak47", slung: true, greets: "word" }, { id: `${b.name}b`, u: q[0], v: q[1], turn: b.turn + PI, dress: "groundCrew", does: "work", hours: DAY }); }
  // ---- the rifle range: four at the line, taking turns, the range officer behind them, and two waiting for theirs. They stand a third turned from their paper, the left shoulder to it ----
  { const hours = [[7, 11.6], [14.8, 17.6]] as const;
    FIRE.lanes.forEach((x, n) => { const [u, v] = fireAt(x, 0); add({ id: `shoot${n + 1}`, u, v, turn: FIRE.turn - BLADED, dress: "soldier", does: "shoot", rifle: "m4a1", n, hours }); });
    const o = fireAt(0, -2.5), w = fireAt(10, -3.2); add({ id: "rangeofficer", u: o[0], v: o[1], turn: FIRE.turn, dress: "soldier", does: "guard", hours, greets: "word" }, ...talk("waiting", w[0], w[1], "soldier", 2, hours)); }
  // ---- fuel, the motor pool, the stores, the fire station, the tower's door ----
  add(...talk("fuel", 1000, -140, "groundCrew", 2, WORK), ...talk("motor", 402, 428, "groundCrew", 3, WORK), ...talk("stores", 700, 388, "groundCrew", 2, WORK), ...talk("fire", 315, -238, "groundCrew", 3, DAY), ...talk("tower", 206, -326, "pilot", 2, DAY));
  // ---- about the quarters: off duty, before the barracks and the mess ----
  add(...talk("quarters1", -1400, 742, "soldier", 3, [[5.5, 9], [15, 23]]), ...talk("quarters2", -1322, 838, "soldier", 2, [[14.5, 23.5]]), ...talk("quarters3", -1090, 743, "soldier", 2, [[6, 23]]), ...talk("mess", -322, 688, "soldier", 3, [[5.8, 8], [12, 13.8], [18, 20]]), ...talk("gym", -330, 804, "soldier", 2, [[16, 21]]));
  // ---- the squad at drill, their sergeant before them: early, and again once the heat's off ----
  { const p = plot("parade"), hours = [[6, 8.6], [16, 17.4]] as const; for (let n = 0; n < 8; n++) { const [u, v] = squadAt(n, 0); add({ id: `squad${n + 1}`, u, v, turn: PI / 2, dress: "soldier", does: "drill", n, hours }); } add({ id: "sergeant", u: p.u, v: p.v + 21, turn: PI, dress: "soldier", does: "guard", hours }); }
  // ---- at prayer in the mosque's yard: the imam, and two rows behind him ----
  { const m = plot("mosque"), t = QIBLA - BASE.yaw, at = { u: m.u, v: m.v + 9.6, turn: t }; for (let n = 0; n < 9; n++) { const [u, v] = n ? from(at, ((n - 1) % 4 - 1.5) * 0.78, -0.9 - 1.25 * Math.floor((n - 1) / 4)) : from(at, 0, 0.75); add({ id: `prayer${n}`, u, v, turn: t, dress: n % 4 === 3 ? "groundCrew" : "soldier", does: "pray", n }); } }
  return out;
})();
/** is he there at this hour? */
export const onDuty = (p: Post, hour: number): boolean => !p.hours || p.hours.some(([a, b]) => (hour >= a && hour < b) || (hour + 24 >= a && hour + 24 < b));

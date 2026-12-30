/**
 * What stands about Al-Bariq's field and along its fences: the lamps' bodies, the signs by the holding lines, windsocks,
 * watchtowers, the lights along the fence, the floodlight masts over the aprons. Built into the base's own Kit (Base.ts), in the
 * base's frame; its materials the Kit's and the base's skin.
 */
import type { Kit } from "../../../kit/Kit";
import { BASE, GATE, HOLD, ROADS, RUN, TAXIWAYS, TOWERS, type P2 } from "./layout";
import { mil, skinned } from "./skin";
import type { FieldLight } from "./surface";

const STEEL = "#8d9395", CREAM = "#d9cba9", OLIVE = "#7f7a63", PI = Math.PI;

/** a watchtower: four raking legs, a cabin open all round over its walls, its ladder in a cage, a searchlight */
export function watchtower(k: Kit): void {
  const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const, wide = (y: number): number => 1.9 - y * 0.068;
  skinned(k, () => {
    for (const [x, z] of legs) { k.box(x * 1.9, -0.4, z * 1.9, 0.9, 0.65, 0.9, "#b5ab97", mil("cast", 0.6)); k.beam(x * 1.9, 0.2, z * 1.9, x * 1.45, 6.6, z * 1.45, 0.2, OLIVE, mil("steel", 0.6)); }
    k.box(0, 6.5, 0, 4.3, 0.22, 4.3, OLIVE, mil("steel", 0.6));
    for (const q of [-1, 1]) { k.box(0, 6.72, q * 1.65, 3.4, 1.05, 0.1, CREAM, mil("ribs", 0.6)); k.box(q * 1.65, 6.72, 0, 0.1, 1.05, 3.2, CREAM, mil("ribs", 0.6)); k.box(0, 7.77, q * 1.65, 3.5, 0.07, 0.2, "#6f6b57", mil("steel", 0.6)); k.box(q * 1.65, 7.77, 0, 0.2, 0.07, 3.1, "#6f6b57", mil("steel", 0.6)); }
    k.box(0, 9.05, 0, 4.4, 0.16, 4.4, "#8d8566", mil("ribs", 0.7));
    k.lod(1);
    for (const y of [2.4, 4.6]) for (const s of [-1, 1]) { const w = wide(y); k.beam(-w, y, s * w, w, y, s * w, 0.09, OLIVE, mil("steel", 0.6)); k.beam(s * w, y, -w, s * w, y, w, 0.09, OLIVE, mil("steel", 0.6)); }
    for (const s of [-1, 1]) for (const [a, b] of [[0.2, 2.4], [2.4, 4.6], [4.6, 6.4]] as const) { const w = wide(a), q = wide(b); k.beam(-w, a, s * w, q, b, s * q, 0.05, OLIVE, mil("steel", 0.5)); k.beam(s * w, a, w, s * q, b, -q, 0.05, OLIVE, mil("steel", 0.5)); }
    for (const [x, z] of legs) k.box(x * 1.62, 7.8, z * 1.62, 0.12, 1.28, 0.12, "#6f6b57", mil("steel", 0.5));
    for (const s of [-1, 1]) k.box(s * 1.1, 0, 3.4, 0.55, 1.05, 2.2, "#b79f76", mil("bags", 0.7));
  });
  k.lod(1);
  // (open all round over its walls: whoever's on watch in it sees, and is seen; a shelf, a lamp under the roof)
  k.box(0, 7.55, -1.4, 2.6, 0.05, 0.42, "#7a6a4c"); k.box(0.7, 7.6, -1.4, 0.34, 0.26, 0.2, OLIVE); k.box(0, 8.95, 0, 0.5, 0.08, 0.2, "#fff1d6", { night: 0.8 });
  for (const s of [-1, 1]) { for (const [y, t] of [[7.68, 0.05], [7.2, 0.04]] as const) { k.box(s * 2.1, y, 0, t, t, 4.2, GREY); k.box(0, y, s * 2.1, 4.2, t, t, GREY); } for (const a of [-2.1, -0.7, 0.7]) { k.box(s * 2.1, 6.72, a, 0.045, 0.96, 0.045, GREY); k.box(a, 6.72, s * 2.1, 0.045, 0.96, 0.045, GREY); } k.beam(s * 2.1, 6.72, 2.1, s * 2.1, 7.7, 2.1, 0.06, GREY); }
  k.lod(2);
  for (const s of [-0.28, 0.28]) k.beam(s, 0, 2.35, s, 7.6, 2.25, 0.05, STEEL);
  for (let y = 0.35; y < 6.6; y += 0.32) k.box(0, y, 2.33, 0.56, 0.03, 0.03, STEEL);
  for (let y = 2.4; y < 6.4; y += 0.8) for (let a = -2; a < 2; a++) { const t = a * 0.7, u = (a + 1) * 0.7; k.beam(Math.sin(t) * 0.42, y, 2.42 + Math.cos(t) * 0.42, Math.sin(u) * 0.42, y, 2.42 + Math.cos(u) * 0.42, 0.03, STEEL); }
  k.lod(1);
  k.cyl(1.3, 9.2, 1.3, 0.08, 0.7, STEEL, { seg: 6 });
  k.place(1.3, 10.1, 1.3, PI, () => { k.cyl(0, 0, -0.3, 0.34, 0.55, "#4d5357", { seg: 10, axis: "z" }); k.cyl(0, 0, 0.26, 0.31, 0.03, "#fff6df", { seg: 10, axis: "z", night: 1 }); });
  k.solid(0, 0, 4.2, 4.2, 0, 1.2); k.solid(0, 0, 4.3, 4.3, 6.4, 6.72);
}

/** a windsock on its mast, streaming down the shamal */
function windsock(k: Kit): void {
  k.cyl(0, 0, 0, 0.09, 7.4, "#e9e6da", { seg: 6 });
  for (let q = 0; q < 5; q++) k.cyl(0, 7 - q * 0.1, 0.1 + q * 0.72, 0.46 - q * 0.055, 0.72, q % 2 ? "#f2efe6" : "#e2641c", { seg: 8, top: 0.405 - q * 0.055, axis: "z", caps: false });
  k.solid(0, 0, 0.3, 0.3, 0, 7);
}

/** a floodlight mast, `h` high, its lamps to the four sides */
export function mast(k: Kit, floods: number[], h = 25): void {
  skinned(k, () => k.cyl(0, -0.2, 0, 0.9, 0.7, "#b3a995", { ...mil("cast", 0.6), seg: 8 }));
  k.cyl(0, 0.5, 0, 0.32, h - 0.5, "#a3a8a9", { seg: 8, top: 0.17, gloss: 0.3 });
  k.box(0, h, 0, 2.6, 0.18, 2.6, "#878d8f");
  k.lod(1);
  for (let a = 0; a < 4; a++) for (const u of [-0.8, 0, 0.8]) k.place(Math.sin(a * PI / 2) * 1.35, h + 0.3, Math.cos(a * PI / 2) * 1.35, a * PI / 2, () => {
    k.box(u, 0, 0, 0.6, 0.45, 0.3, "#5d6264"); k.quad([u - 0.25, 0.04, 0.16], [u + 0.25, 0.04, 0.16], [u + 0.25, 0.4, 0.16], [u - 0.25, 0.4, 0.16], "#fff3da", { night: 1 });
  });
  k.solid(0, 0, 1.2, 1.2, 0, h);
  const p = k.toWorld(0, h + 0.4, 0); floods.push(p.x, p.y, p.z);
}
/** a road lamp `h` high, its arm over the road (+z) */
export function lampPost(k: Kit, out: number[], h = 7.5): void {
  k.box(0, 0, 0, 0.3, 0.5, 0.3, "#8a8f90"); k.cyl(0, 0.4, 0, 0.09, h - 0.4, "#9ba0a1", { seg: 6, top: 0.06 }); k.beam(0, h - 0.1, 0, 0, h + 0.15, 1.5, 0.07, "#9ba0a1");
  k.lod(1); k.box(0, h + 0.08, 1.8, 0.26, 0.12, 0.7, "#6c7274"); k.box(0, h + 0.05, 1.8, 0.2, 0.03, 0.6, "#ffe7bd", { night: 1 }); k.lod(0);
  k.solid(0, 0, 0.3, 0.3, 0, h);
  const p = k.toWorld(0, h, 1.8); out.push(p.x, p.y, p.z);
}

const GREY = "#7f8078";
/** where the masts' floodlights are pointed, out over the aprons: the light comes down on the concrete there, not only round their feet (plan) */
export const AIMED: P2[] = [...[405, 470, 540, 610, 680, 750, 805].flatMap(u => [-225, -285, -345, -405].map((v): P2 => [u, v])), ...[-290, -230, -170, -110, -50, 10].map((u): P2 => [u, -285])];
/** where the masts stand: along the aprons, clear of every wing's way */
export const MASTS: P2[] = [[-352, -252], [-150, -248], [52, -252], [140, -296], [372, -160], [595, -160], [812, -160], [356, -290], [356, -410], [826, -290], [826, -410], [900, -128], [1090, -128], [-700, -38], [-1000, -38], [-1270, -38], [320, 430], [520, 555], [1180, 780], [1570, 780], [1180, 900], [1570, 900]];

/** the base's sirens, so there's one near wherever you stand: on masts all over it (and one on the lamp post of each launcher's place) */
export const SIRENS: P2[] = [[52, -252], [520, 555], [-1270, -38], [-700, -38], [812, -160], [1570, 780]];
/** a siren's horns, four ways round, on a post at the middle */
export function siren(k: Kit, y: number): void { k.lod(1); k.box(0, y - 0.1, 0, 0.34, 0.5, 0.34, "#8a8f90"); for (let i = 0; i < 4; i++) k.place(0, y, 0, i * Math.PI / 2, () => { k.beam(0, 0.12, 0.1, 0, 0.12, 0.42, 0.1, "#c9c6b8"); k.box(0, -0.04, 0.52, 0.5, 0.34, 0.2, "#c9c6b8"); k.box(0, 0, 0.625, 0.42, 0.26, 0.02, "#2b2c2a"); }); k.lod(0); }

const near = (u: number, v: number, a: P2, b: P2): number => { const x = b[0] - a[0], z = b[1] - a[1], t = Math.min(1, Math.max(0, ((u - a[0]) * x + (v - a[1]) * z) / (x * x + z * z || 1))); return Math.hypot(u - a[0] - x * t, v - a[1] - z * t); };

export function* edge(kit: Kit, lights: readonly FieldLight[], lamps: number[], floods: number[], aimed: number[]): Generator<void, void, unknown> {
  // (each thing stood by itself, so it's in the square it stands in)
  const C = Math.cos(BASE.yaw), S = Math.sin(BASE.yaw), at = (u: number, v: number, turn: number, build: () => void): void => kit.place(BASE.x + u * C + v * S, BASE.y, BASE.z - u * S + v * C, BASE.yaw + turn, build);
  let n = 0;
  // ---- the lamps' bodies by the runway and the taxiways ----
  for (const l of lights) {
    at(l.u, l.v, 0, () => {
      kit.lod(2);
      if (l.aim && l.aim[1] > 0.5) { kit.box(0, 0.3, 0, 1.1, 0.5, 1.1, "#d8602a"); for (const q of [-0.4, 0.4]) kit.box(q, 0, 0, 0.06, 0.3, 0.06, STEEL); return; }
      const lead = !!l.day, top = Math.max(0.05, l.y - 0.06);
      kit.box(0, 0, 0, 0.07, top, 0.07, lead ? "#d8602a" : "#d9a521"); kit.box(0, top, 0, 0.17, 0.13, 0.17, l.col[2] > 0.9 && l.col[0] < 0.5 ? "#2f55d8" : "#e9e6da");
    });
    if (++n % 60 === 0) yield;
  }
  // ---- at each holding line the red sign both sides, and the taxiway's own ----
  for (const t of TAXIWAYS) if (/^A\d$/.test(t.name)) for (const sd of [-1, 1]) at(t.pts[0]![0] + sd * 23, RUN.v + HOLD, 0, () => {
    kit.lod(1); kit.box(0, 0, 0, 5.2, 0.28, 0.5, "#8d8f90");
    kit.sign(-0.85, 0.3, 0.1, 3.2, 1.05, { en: "32-14", style: "plate", bg: "#c4231d", fg: "#ffffff" }, { night: 0.8, thick: 0.25 });
    kit.sign(1.75, 0.3, 0.1, 1.5, 1.05, { en: t.name, style: "plate", bg: "#17191b", fg: "#f2c62a" }, { night: 0.8, thick: 0.25 });
    kit.solid(0, 0, 5.2, 0.5, 0, 1.4);
  });
  yield;
  for (const [u, v] of [[-1180, RUN.v + 70], [1180, RUN.v + 70], [240, -245]] as const) at(u, v, 2.6, () => windsock(kit));
  // ---- watchtowers, their ladders to the base's side ----
  for (const [u, v] of TOWERS) { const iu = Math.abs(u) > 1900 ? Math.sign(u) * 1963 : u, iv = Math.abs(v) > 1200 ? Math.sign(v) * 1213 : v; at(iu, iv, Math.atan2(-u / BASE.hu, -v / BASE.hv), () => watchtower(kit)); yield; }
  for (const [u, v] of MASTS) { at(u, v, 0, () => { mast(kit, floods); if (SIRENS.some(s => s[0] === u && s[1] === v)) siren(kit, 9); }); yield; }
  for (const [u, v] of AIMED) at(u, v, 0, () => { const p = kit.toWorld(0, 19, 0); aimed.push(p.x, p.y, p.z); });
  // ---- the lights along the fence, on the patrol road's inner side ----
  const { hu, hv } = BASE, along = (a: number, b: number, c: number, d: number, turn: number, every: number): void => { const L = Math.hypot(c - a, d - b); for (let q = every / 2; q < L; q += every) { const u = a + (c - a) * q / L, v = b + (d - b) * q / L; if (Math.abs(u - GATE.u) < 14 && v > 1000) continue; at(u, v, turn, () => lampPost(kit, lamps, 8)); } };
  along(-hu + 70, -hv + 70, hu - 70, -hv + 70, PI, 95); along(-hu + 70, hv - 70, hu - 70, hv - 70, 0, 95); along(-hu + 70, -hv + 100, -hu + 70, hv - 100, -PI / 2, 95); along(hu - 70, -hv + 100, hu - 70, hv - 100, PI / 2, 95);
  yield;
  // ---- along the roads people live and work on ----
  for (const r of ROADS) {
    if (r.name.startsWith("round")) continue;
    for (let i = 1; i < r.pts.length; i++) {
      const [a, b] = r.pts[i - 1]!, [c, d] = r.pts[i]!, L = Math.hypot(c - a, d - b), du = (c - a) / L, dv = (d - b) / L, o = r.width / 2 + (r.town ? 2.7 : 1.4);
      for (let q = 22, k = 0; q < L; q += 44, k++) {
        const sd = r.town && k % 2 ? -1 : 1, u = a + du * q + dv * o * sd, v = b + dv * q - du * o * sd;
        if (ROADS.some(x => x !== r && x.pts.some((p, j) => j > 0 && near(u, v, x.pts[j - 1]!, p) < x.width / 2 + 1.2)) || r.name === "avenue" && v > 1195 && v < 1300) continue;
        at(u, v, Math.atan2(-dv * sd, du * sd), () => lampPost(kit, lamps));
      }
    }
    yield;
  }
}

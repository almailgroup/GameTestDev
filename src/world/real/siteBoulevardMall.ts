/**
 * Boulevard's shopping building in Salmiya and its three outlying wings, on their real outlines
 * (siteParksData.ts, from OpenStreetMap). The main one (`boulevardMall`): a long curved block of three
 * storeys, cream stone over a glazed ground floor, its flat grey roofs crowded with plant, its food
 * hall a quarter of a round drum on the lake, its car park full of cars. At its north end, over the
 * lane, a quarter-round wing (`boulevardQuarter`), its curved front of dark glass set back behind
 * piers under a wide grey roof, and behind that a low crescent (`boulevardCrescent`) with a terrace of
 * white parasols; at its south end a wing under a great slanting roof (`boulevardSouth`). A covered
 * bridge joins each end to the mall over the lane. Each is a site of its own, all in the mall's metres.
 */
import { rng, type Kit } from "../kit/Kit";
import { parked } from "../traffic/vehicles";
import type { P2 } from "./sites";
import type { SiteCtx } from "./siteBuilders";
import { hang } from "./siteBuildersExtra";
import { BLVD_BAYS, BLVD_CRESCENT, BLVD_MALL, BLVD_QUARTER, BLVD_SOUTH } from "./siteParksData";
import { deck, fill, offsetRing, type V3 } from "./parkLand";
import { glassFront, type FrontLook } from "./parkFronts";
import { twinLamp, type Name } from "./parkProps";

type Gen = Generator<void, void, unknown>;
const STONE = "#e6d9bf", STONE2 = "#e2d4b8", BAND = "#cdbb98", COPE = "#f1e8d4", GLASS = "#7d9ba6", DARK = "#3f5560", METAL = "#4a4038", LOW = -1.2;

interface Wall { a: P2; b: P2; x: number; z: number; L: number; yaw: number }
/** a ring's walls, each with the way it faces (its outside is +z of a frame turned `yaw`) */
export function walls(r: readonly P2[]): Wall[] {
  return r.map((a, i) => { const b = r[(i + 1) % r.length]!; return { a, b, x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, L: Math.hypot(b[0] - a[0], b[1] - a[1]), yaw: Math.atan2(-(b[1] - a[1]), b[0] - a[0]) }; });
}
const between = (a: P2, b: P2, t: number): P2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** a wall's stone up to its parapet `h` over `H`, the parapet's back and top, its solid */
function stone(k: Kit, w: Wall, H: number, col: string, low = LOW, h = 1.1): void {
  k.lod(0);
  k.quad([-w.L / 2, low, 0], [w.L / 2, low, 0], [w.L / 2, H + h, 0], [-w.L / 2, H + h, 0], col, { grain: "ashlar" });
  k.quad([w.L / 2, H, -0.3], [-w.L / 2, H, -0.3], [-w.L / 2, H + h, -0.3], [w.L / 2, H + h, -0.3], BAND);
  k.quad([-w.L / 2, H + h, 0], [w.L / 2, H + h, 0], [w.L / 2, H + h, -0.3], [-w.L / 2, H + h, -0.3], COPE);
  k.solid(0, -1, w.L, 2, low, H + h);
}
/** a window in a wall: its glass, its sill and lintel near */
function pane(k: Kit, x: number, y: number, w: number, h: number, col = "#6d8793", night = 0.35): void {
  k.lod(0); k.quad([x - w / 2, y, 0.06], [x + w / 2, y, 0.06], [x + w / 2, y + h, 0.06], [x - w / 2, y + h, 0.06], col, { gloss: 0.8, night });
}

/** the way in, in a stone frame that stands out from the wall behind it (z = 0): a tall glazed front with its doors, a canopy, the name */
function porch(k: Kit, life: SiteCtx["life"], o: { W?: number; H?: number; w?: number; h?: number; doors?: readonly number[]; name?: Name; look?: Partial<FrontLook> } = {}): void {
  const W = o.W ?? 15, H = o.H ?? 11.6, w = o.w ?? 11.2, h = o.h ?? 8.8, p = (W - w) / 2, doors = o.doors ?? [-3.7, 0, 3.7];
  k.lod(0);
  for (const s of [-1, 1]) k.box(s * (w + p) / 2, -0.4, 1.2, p, H + 0.4, 3.4, "#efe4cb", { grain: "ashlar", sat: true });
  k.box(0, h, 1.2, w, H - h, 3.4, "#efe4cb", { grain: "ashlar" });
  k.place(0, 0, 2.72, 0, () => glassFront(k, w - 0.04, h - 0.02, { frame: METAL, room: "lobby", deep: 2.4, doors, head: 2.9, back: "#dccfb2", glass: "#86a7b2", gap: 1.9, open: true, ...o.look }));
  k.lod(1); for (let y = 4.9; y < h - 0.6; y += 1.9) k.box(0, y, 2.74, w - 0.04, 0.08, 0.1, METAL);
  k.lod(0); k.box(0, 3.5, 4.2, w + 0.6, 0.28, 3.2, "#7a3f2a");
  if (o.name) k.sign(0, h + (H - h - 1.5) / 2, 3, Math.min(9.6, w), 1.5, { ...o.name, style: "shop", bg: "#3a2a20", fg: "#f6e9cd" }, { night: 1 });
  k.solid(0, 1.2, W, 3.4, 0, H);
  for (const d of doors) hang(k, life, "enter", d, 4.6, Math.PI, 3, 1);
  k.lampLight(life.lamps, 0, 3.3, 4.6);
}

/** a covered bridge from `a` to `b`, `w` wide, over whatever's between: nothing of it but its two ends comes near the ground */
function link(k: Kit, a: P2, b: P2, w = 3.6): void {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) + 0.6;
  k.patch((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  k.place((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2, Math.atan2(b[0] - a[0], b[1] - a[1]), () => {
    k.lod(0);
    k.box(0, 5.3, 0, w, 0.5, L, STONE2); k.box(0, 8.3, 0, w + 0.5, 0.4, L, "#d8cbac");
    for (const s of [-1, 1]) { k.box(s * (w / 2 - 0.08), 5.8, 0, 0.16, 1, L, STONE); const x = s * (w / 2 - 0.1), [p, q] = s > 0 ? [L / 2, -L / 2] : [-L / 2, L / 2]; k.quad([x, 6.8, p], [x, 6.8, q], [x, 8.3, q], [x, 8.3, p], GLASS, { gloss: 0.85, night: 0.7 }); }
    k.solid(0, 0, w, L, 5.3, 8.7);
  });
}

export function* boulevardMall(k: Kit, c: SiteCtx): Gen {
  const life = c.life, H = 14, ring = BLVD_MALL, g = (x: number, z: number) => c.ground(x, z);
  const ins = [[48.1, -14.8, 1.044], [23.8, 46.6, 1.378], [-52.7, 16.9, -1.87]] as const;
  k.lod(0);
  fill(k, ring, H, "#a9a9a4", { walk: c });
  yield;
  for (const [i, w] of walls(ring).entries()) {
    const n = Math.max(1, Math.round(w.L / 6)), east = Math.sin(w.yaw) > 0.35;
    k.place(w.x, 0, w.z, w.yaw, () => {
      stone(k, w, H, i % 2 ? STONE : STONE2);
      k.box(0, 4.6, 0.12, w.L, 0.5, 0.24, BAND); k.box(0, 9.4, 0.1, w.L, 0.35, 0.2, BAND);
      for (let q = 0; q < n; q++) {
        const x = -w.L / 2 + (q + 0.5) * w.L / n, W = w.L / n, wx = w.x + x * Math.cos(w.yaw), wz = w.z - x * Math.sin(w.yaw);
        // (behind a way in the wall's plain)
        if (ins.some(([u, v]) => Math.hypot(u - wx, v - wz) < 7.5 + W * 0.45)) continue;
        // shop windows along the ground, tall windows over them
        pane(k, x, 0.15, W * 0.82, 3.75, GLASS, 0.85);
        if ((q + i) % 3 !== 1) for (const [y, h] of [[5.7, 2.9], [10.2, 2.4]] as const) pane(k, x, y, W * 0.4, h);
        k.lod(1);
        k.box(x - W / 2, 0, 0.1, W * 0.14, H - 0.04, 0.3, q % 2 ? "#efe4cb" : STONE);
        k.box(x, 3.95, 0.7, W * 0.84, 0.12, 1.4, east ? "#7a3f2a" : "#5b6a5f");
      }
    });
    if (i % 4 === 3) yield;
  }
  // the food hall's drum over the lake end
  k.place(-20, 0, -28, 0, () => {
    const R = 42, N = 14, a0 = 2.35, a1 = 4.1, HH = 11, p = (a: number, r: number, y: number): V3 => [Math.cos(a) * r, y, Math.sin(a) * r];
    k.lod(0);
    for (let i = 0; i < N; i++) {
      const a = a0 + (a1 - a0) * i / N, b = a0 + (a1 - a0) * (i + 1) / N, m = (a + b) / 2;
      k.quad(p(a, R + 1.4, H + 2.6), p(b, R + 1.4, H + 2.6), p(b, 4, H + 4.2), p(a, 4, H + 4.2), i % 2 ? "#8a6a52" : "#94735a", { both: true });
      k.quad(p(b, R + 1.4, H + 1.4), p(a, R + 1.4, H + 1.4), p(a, R + 1.4, H + 2.6), p(b, R + 1.4, H + 2.6), "#e9dec6", { both: true });
      k.quad(p(b, 22, H), p(a, 22, H), p(a, 22, H + 3.4), p(b, 22, H + 3.4), "#d9cbac", { both: true });
      if (i % 2 === 0) { const q = p(m, R + 0.7, 0); k.box(q[0], LOW, q[2], 0.5, HH + 4.6, 0.5, COPE, { yaw: -m }); k.solid(q[0], q[2], 0.6, 0.6, LOW, HH + 4); }
    }
  });
  yield;
  // on its roofs: skylights over the walk within, the plant in rows
  k.lod(1);
  const rnd = rng(590);
  for (let i = 0; i < 14; i++) { const t = i / 14, x = 66 - 90 * Math.sin(t * 1.55), z = -110 + 235 * t; k.place(x, H, z, 1.0 - t * 1.0 + 0.6, () => { if (i % 3 === 1) k.roof(0, 0.3, 0, 7, 2, 11, "#9fb9c2", { gloss: 0.8, night: 0.5 }); else for (let q = 0; q < 4; q++) k.box((q - 1.5) * 3.4, 0, (rnd() - 0.5) * 6, 2.4, 1.3 + rnd() * 1.2, 3.2, q % 2 ? "#cfcec8" : "#bdbdb7"); }); }
  // its front doors on the car park's side, and the lake's
  for (const [x, z, yaw] of ins) {
    k.patch(x, z);
    k.place(x, g(x, z), z, yaw, () => {
      porch(k, life, { name: { ar: "مجمع البوليفارد", en: "BOULEVARD" } });
      hang(k, life, "chat", 5, 8, 0, 3, 1.3); hang(k, life, "wait", -5, 7.4, 0.3, 2, 1.2);
      for (const s of [-1, 1]) { k.lod(0); k.box(s * 9.2, 0, 4, 2.2, 0.7, 2.2, "#d6c7a8", { sat: true }); k.ball(s * 9.2, 1.1, 4, 0.95, "#5c7a3c", { seg: 6, squash: 0.8 }); k.solid(s * 9.2, 4, 2.2, 2.2, 0, 0.7); }
    });
    yield;
  }
  // lamps down its walk, but not before its doors
  for (const w of walls(offsetRing(ring, 3.4))) if (w.L > 14) {
    for (const t of w.L > 40 ? [0.25, 0.75] : [0.5]) { const [x, z] = between(w.a, w.b, t); if (!ins.some(([u, v]) => Math.hypot(u - x, v - z) < 12)) { k.patch(x, z); k.place(x, g(x, z), z, w.yaw, () => twinLamp(k, life, 4.4)); } }
  }
  yield;
  // the cars in its car park, in the bays that are painted there (streets/bays.ts)
  const pick = rng(2707);
  let cars = 0;
  for (const [x0, z0, x1, z1, n, face] of BLVD_BAYS) for (let i = 0; i < n; i++) {
    const t = n > 1 ? i / (n - 1) : 0, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
    // (fuller towards the doors)
    if (pick() > 0.78 - Math.min(0.42, Math.hypot(x - 45, z - 20) / 220)) continue;
    k.patch(x, z);
    k.place(x, g(x, z) + 0.03, z, BLVD_BAYS_YAW + (face > 0 ? 0 : Math.PI) + (pick() < 0.25 ? Math.PI : 0) + (pick() - 0.5) * 0.05, () => parked(k, "car", 2707 + cars * 97));
    if (++cars % 6 === 0) yield;
  }
}
/** the way the bays of its car park run (across the aisles) */
const BLVD_BAYS_YAW = -0.435;

/** one bay of a glazed front `w.L` long, from the ground up to `H`: dark glass, its bars, and if `door` a lit way in through the middle of it */
function glazed(k: Kit, life: SiteCtx["life"], L: number, H: number, y: number, door: boolean): void {
  const D = 6.4, dh = 3.4, X = L / 2, pane = (a: number, b: number, y0: number): void => k.quad([a, y0, 0], [b, y0, 0], [b, H, 0], [a, H, 0], DARK, { gloss: 0.9, night: 0.6 });
  k.lod(0);
  if (door) {
    pane(-X, -D / 2, LOW); pane(D / 2, X, LOW); pane(-D / 2, D / 2, y + dh);
    k.place(0, y, 0, 0, () => glassFront(k, D, dh, { frame: "#2c3337", room: "lobby", deep: 3, doors: [-1.3, 1.3], head: 2.7, glass: DARK, life, open: true }));
  } else pane(-X, X, LOW);
  k.lod(1);
  const n = Math.max(1, Math.round(L / 2.6));
  for (let i = 0; i <= n; i++) { const x = -X + L * i / n; if (!door || Math.abs(x) > D / 2 + 0.2) k.box(x, y, 0.03, 0.1, H - y, 0.12, "#2c3337", { sat: true }); }
  for (const h of [3.4, 6]) if (y + h < H - 0.4) k.box(0, y + h, 0.03, L, 0.1, 0.12, "#2c3337");
  k.lod(0);
  k.solid(0, -1, L, 2, LOW, H);
}

/** the quarter-round wing over the lane from the mall's north end */
export function* boulevardQuarter(k: Kit, c: SiteCtx): Gen {
  const life = c.life, g = (x: number, z: number) => c.ground(x, z), r = BLVD_QUARTER, H = 10, inn = offsetRing(r, -3.6), out = offsetRing(r, 0.5);
  // (its curved front is the outline's points 3 … 9, the roof's edge; the glass stands 3.6 m in from it)
  const s3 = between(r[3]!, r[2]!, 3.6 / 14.6), s9 = between(r[9]!, r[0]!, 3.6 / 66.5), body: P2[] = [r[0]!, r[1]!, r[2]!, s3, ...inn.slice(4, 9), s9], edge: P2[] = [s3, ...inn.slice(4, 9), s9], eave: P2[] = [between(out[3]!, r[3]!, 0), ...out.slice(4, 10)];
  k.lod(0);
  fill(k, body, H, "#7b7880", { walk: c });
  yield;
  for (const [i, w] of walls(body).entries()) {
    k.patch(w.x, w.z);
    const y = g(w.x, w.z), front = i >= 3 && i < 9;
    k.place(w.x, 0, w.z, w.yaw, () => {
      if (front) {
        glazed(k, life, w.L, H - 1.2, y, i === 3 || i === 6);
        k.lod(0); k.quad([-w.L / 2, H - 1.2, 0], [w.L / 2, H - 1.2, 0], [w.L / 2, H + 1.3, 0], [-w.L / 2, H + 1.3, 0], STONE); k.quad([w.L / 2, H, -0.3], [-w.L / 2, H, -0.3], [-w.L / 2, H + 1.3, -0.3], [w.L / 2, H + 1.3, -0.3], BAND); k.quad([-w.L / 2, H + 1.3, 0], [w.L / 2, H + 1.3, 0], [w.L / 2, H + 1.3, -0.3], [-w.L / 2, H + 1.3, -0.3], COPE);
      } else {
        stone(k, w, H, i % 2 ? STONE : STONE2, LOW, 1.3);
        if (w.L > 12) { k.box(0, 4.7, 0.1, w.L, 0.4, 0.2, BAND); for (let q = 0; q < Math.floor(w.L / 6); q++) { const x = (q - (Math.floor(w.L / 6) - 1) / 2) * 6; if (q % 3 !== 2) pane(k, x, 6.2, 2.6, 1.5); if (i === 0 && q % 2) pane(k, x, 0.4 + y, 3.4, 3.2, GLASS, 0.7); } }
      }
    });
    if (i % 3 === 2) yield;
  }
  // the roof that oversails the walk: down a little to its edge, its fascia, its soffit; the paving under it
  k.lod(0);
  for (let i = 0; i + 1 < edge.length; i++) {
    const a = edge[i]!, b = edge[i + 1]!, p = eave[i]!, q = eave[i + 1]!, m = 5;
    k.patch((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); k.lod(0);
    for (let j = 0; j < m; j++) {
      const a1 = between(a, b, j / m), b1 = between(a, b, (j + 1) / m), p1 = between(p, q, j / m), q1 = between(p, q, (j + 1) / m), v = (t: P2, y: number): V3 => [t[0], y, t[1]];
      k.quad(v(a1, H + 0.35), v(p1, H - 0.35), v(q1, H - 0.35), v(b1, H + 0.35), j === m - 1 ? "#8a99a4" : "#9aa9b3", { gloss: 0.3 });
    }
    const v = (t: P2, y: number): V3 => [t[0], y, t[1]];
    k.quad(v(p, H - 1), v(q, H - 1), v(q, H - 0.35), v(p, H - 0.35), "#8c9ba6", { both: true });
    k.quad(v(p, H - 1), v(a, H - 1), v(b, H - 1), v(q, H - 1), "#d9d2c2", { both: true, night: 0.3 });
    const far = (t: P2, u: P2): P2 => between(t, u, 1.3), pa = far(a, p), qa = far(b, q), G = (t: P2): V3 => [t[0], g(t[0], t[1]) + 0.05, t[1]];
    deck(k, c, G(a), G(pa), G(qa), G(b), i % 2 ? "#cdb49c" : "#c8ad95", { grain: "pave" });
  }
  for (const [t, u] of [[edge[0]!, eave[0]!], [edge[edge.length - 1]!, eave[eave.length - 1]!]] as const) k.quad([t[0], H - 1, t[1]], [u[0], H - 1, u[1]], [u[0], H - 0.35, u[1]], [t[0], H + 0.35, t[1]], STONE, { both: true });
  yield;
  // its piers, cream, each with its white braces up to the roof's edge
  for (let i = 0; i + 1 < eave.length; i++) for (const t of i ? [0.5, 1] : [0.06, 0.5, 1]) {
    const e = between(eave[i]!, eave[i + 1]!, t), n = between(edge[i]!, edge[i + 1]!, t), [x, z] = between(e, n, 0.3), y = g(x, z), a = Math.atan2(e[0] - n[0], e[1] - n[1]);
    k.patch(x, z);
    k.place(x, y, z, a, () => {
      k.lod(0); k.box(0, -0.4, 0, 0.75, H - 0.64 - y, 0.95, "#efe4cb", { sat: true }); k.solid(0, 0, 0.8, 1, -0.4, H - 1 - y);
      k.lod(1); for (const s of [-1, 1]) { k.beam(s * 0.3, H - y - 3.6, 0.3, s * 1.9, H - y - 1.02, 1.1, 0.12, "#f4f1e8"); k.beam(s * 0.3, H - y - 2.3, 0.3, s * 1.1, H - y - 1.02, 0.7, 0.1, "#f4f1e8"); }
      if (i % 2 === 0 && t === 0.5) k.lampLight(life.lamps, 0, H - y - 2, -1.4);
    });
  }
  yield;
  // on the roof: the plant behind its screen, the skylight
  k.lod(1);
  k.place(141, H, -134, -0.5, () => { k.box(0, 0, 0, 13, 1.7, 6, "#e0d3b6"); for (let i = 0; i < 3; i++) k.box(-4 + i * 4, 1.7, 0, 2.6, 0.5, 3.4, "#c3c3bd"); });
  k.place(157, H, -144, 0.6, () => { k.box(0, 0, 0, 7, 0.9, 5, STONE); k.box(0, 0.9, 0, 5.6, 0.2, 3.6, "#9fb9c2", { gloss: 0.8, night: 0.5 }); });
  link(k, [112, -107.3], [130.5, -118.1]);
  hang(k, life, "chat", 158, -99, 0, 3, 1.6, g(158, -99)); hang(k, life, "wait", 146.5, -92, 0.6, 3, 1.4, g(146.5, -92));
  // the lamps along its walk
  for (const [i, w] of walls(offsetRing(r, 3.6)).entries()) if (i >= 3 && i < 9 && i % 2) { k.patch(w.x, w.z); k.place(w.x, g(w.x, w.z), w.z, w.yaw, () => twinLamp(k, life, 4.4)); }
}

/** the low crescent behind it: a curved block along the main street, and on its hollow side a terrace of white parasols over an arcade */
export function* boulevardCrescent(k: Kit, c: SiteCtx): Gen {
  const life = c.life, g = (x: number, z: number) => c.ground(x, z), r = BLVD_CRESCENT, H = 8.8, T = 4.6;
  // (the outline: its hollow side's points 0 … 4 from the west, then round its back; the line the taller block stops at)
  const mid: P2[] = [[104.9, -186.6], [114, -188], [125, -185.4], [135, -179.2], [142.6, -171.8], [148.6, -166.5]], tall: P2[] = [...mid, ...r.slice(5, 12)], low: P2[] = [...r.slice(0, 5), ...[...mid].reverse()];
  k.lod(0);
  fill(k, tall, H, "#7f8f90", { walk: c }); fill(k, low, T, "#c9b8a0", { walk: c });
  yield;
  for (const [i, w] of walls(tall).entries()) {
    k.patch(w.x, w.z);
    k.place(w.x, 0, w.z, w.yaw, () => {
      // (over the terrace the wall starts at its floor)
      const over = i < 5;
      stone(k, w, H, i % 2 ? STONE : STONE2, over ? T : LOW, 0.9);
      if (over) { pane(k, 0, T + 0.3, w.L * 0.8, 2.9, GLASS, 0.75); k.lod(1); for (const s of [-1, 1]) k.box(s * w.L * 0.2, T + 0.3, 0.08, 0.1, 2.9, 0.08, METAL, { sat: true }); }
      else if (w.L > 6) { k.box(0, 4.7, 0.1, w.L, 0.35, 0.2, BAND); const n = Math.max(1, Math.round(w.L / 5)); for (let q = 0; q < n; q++) pane(k, (q - (n - 1) / 2) * w.L / n, 5.9, 1.7, 1.6); }
    });
    if (i % 4 === 3) yield;
  }
  for (const [i, w] of walls(low).entries()) {
    if (i > 4 && i < 10) continue;
    k.patch(w.x, w.z);
    const y = g(w.x, w.z), arcade = i < 4;
    k.place(w.x, 0, w.z, w.yaw, () => {
      if (!arcade) { stone(k, w, T, STONE2, LOW, 1.1); return; }
      // the arcade: glass between piers, a deep band over it, the terrace's parapet
      glazed(k, life, w.L, T - 0.7, y, i === 1);
      k.lod(0); k.box(0, T - 0.7, 0.1, w.L + 0.2, 1.8, 0.7, i % 2 ? STONE : STONE2);
      for (let q = 0; q <= 2; q++) { const x = (q - 1) * (w.L / 2 - 0.35); if (i === 1 && q === 1) continue; k.box(x, LOW, 0.3, 0.7, T - 0.7 - LOW, 0.7, "#efe4cb", { sat: true }); k.solid(x, 0.3, 0.7, 0.7, LOW, T); }
      k.solid(0, 0, w.L, 0.6, T, T + 1.1);
    });
    if (i % 2) yield;
  }
  // the parasols, round and white, on the terrace
  for (const t of [[111, -181], [121, -179.5], [130.5, -174.2], [138.6, -166.6]] as const) {
    k.patch(t[0], t[1]);
    k.place(t[0], T, t[1], 0, () => { k.lod(0); k.cyl(0, 0, 0, 0.12, 3.2, "#d9dcdc", { seg: 5, caps: false }); k.cyl(0, 2.7, 0, 3.4, 0.9, "#f4f3ee", { seg: 12, top: 0.25, night: 0.3 }); k.lod(1); for (let i = 0; i < 3; i++) { const a = i * 2.1; k.cyl(Math.cos(a) * 1.9, 0, Math.sin(a) * 1.9, 0.5, 0.75, "#e8e0d0", { seg: 6, top: 0.5 }); } });
  }
  k.lod(1);
  for (let i = 0; i < 5; i++) { const [x, z] = ([[112, -196], [122, -194.5], [132, -190.5], [141, -184], [149, -176]] as const)[i]!; k.box(x, H, z, 3, 1.2, 2.2, i % 2 ? "#cfcec8" : "#bdbdb7", { yaw: -0.2 - i * 0.15, sat: true }); }
  // the court between it and the wing in front, lit, somewhere to stand about
  hang(k, life, "chat", 120, -164, 0, 3, 1.6, g(120, -164)); hang(k, life, "wait", 112, -167, 0.4, 3, 1.4, g(112, -167));
  for (const [x, z] of [[112.4, -162], [128, -158.4]] as const) { k.patch(x, z); k.place(x, g(x, z), z, 0.3, () => twinLamp(k, life, 4.4)); }
}

/** the south wing: cream walls and a corner of dark glass towards the mall, most of it under one great slanting grey roof */
export function* boulevardSouth(k: Kit, c: SiteCtx): Gen {
  const life = c.life, g = (x: number, z: number) => c.ground(x, z), r = BLVD_SOUTH, H = 10.5;
  k.lod(0);
  fill(k, r, H, "#7f8f90", { walk: c });
  yield;
  // (its walls: 0 south, 1 south-east, 2 east to the car park, 3 north to the mall, 4 west)
  for (const [i, w] of walls(r).entries()) {
    k.patch(w.x, w.z);
    const y = g(w.x, w.z), col = i % 2 ? STONE : STONE2, G = i === 2 ? 17 : i === 3 ? 15 : 0;
    k.place(w.x, 0, w.z, w.yaw, () => {
      stone(k, w, H, col, LOW, 1.1);
      // the glass corner, a hand out from the stone: at the end of the east wall, the beginning of the north one
      if (G) {
        const x = i === 2 ? w.L / 2 - G / 2 : -w.L / 2 + G / 2;
        k.quad([x - G / 2, LOW, 0.12], [x + G / 2, LOW, 0.12], [x + G / 2, H + 0.4, 0.12], [x - G / 2, H + 0.4, 0.12], DARK, { gloss: 0.9, night: 0.5 });
        k.box(x, H + 0.4, 0.06, G + 0.2, 0.3, 0.3, "#2c3337");
        k.lod(1); for (let q = 0; q <= 6; q++) k.box(x - G / 2 + G * q / 6, y, 0.14, 0.1, H + 0.4 - y, 0.1, "#2c3337", { sat: true }); for (const h of [3.4, 6.8]) k.box(x, y + h, 0.14, G, 0.1, 0.1, "#2c3337");
        k.lod(0);
      }
      k.box(G ? (i === 2 ? -G / 2 : G / 2) : 0, 4.7, 0.1, w.L - G, 0.4, 0.2, BAND);
      const from = i === 3 ? -w.L / 2 + G + 2 : -w.L / 2 + 2, to = i === 2 ? w.L / 2 - G - 8 : w.L / 2 - 2, n = Math.max(0, Math.floor((to - from) / 6));
      for (let q = 0; q < n; q++) { const x = from + (q + 0.5) * (to - from) / n; pane(k, x, 6, 2.4, 2.2); if (i === 3 && q % 2 === 0) pane(k, x, y + 0.3, 3.6, 3.4, GLASS, 0.7); }
    });
    yield;
  }
  // the way in, in its stone frame beside the glass on the car park's side
  { const w = walls(r)[2]!, t = (w.L - 17 - 5) / w.L, [x, z] = between(w.a, w.b, t); k.patch(x, z); k.place(x, g(x, z), z, w.yaw, () => porch(k, life, { W: 9.4, w: 6.8, h: 5.2, H: 8.2, doors: [-1.4, 1.4], name: { ar: "الجناح الجنوبي", en: "SOUTH WING" } })); }
  yield;
  // the slanting roof: a wedge, its high edge a wall of dark louvres to the north
  k.patch(16, 200);
  { const a: P2 = between(r[4]!, r[0]!, 0.68), b: P2 = between(r[1 + 1]!, r[3]!, 0.36), v = (p: P2, y: number): V3 => [p[0], y, p[1]], e = H + 1.12, t = H + 5.6, [s, q, w] = [r[0]!, r[1]!, r[2]!];
    // (in from the walls' coping by a hand)
    const m: P2 = [16, 196], i = (p: P2): P2 => between(p, m, 0.02), [A, B, S, Q, W] = [i(a), i(b), i(s), i(q), i(w)];
    k.lod(0);
    k.quad(v(A, t), v(S, e), v(Q, e), v(B, t), "#6a6972", { gloss: 0.15, both: true }); k.tri(v(B, t), v(Q, e), v(W, e + 1), "#64636c", { both: true });
    k.quad(v(B, H), v(A, H), v(A, t), v(B, t), "#39424a", { gloss: 0.5, night: 0.25, both: true });
    k.tri(v(A, H), v(S, e), v(A, t), "#57565e", { both: true }); k.tri(v(B, H), v(B, t), v(W, e + 1), "#57565e", { both: true }); k.quad(v(S, H), v(Q, H), v(Q, e), v(S, e), "#57565e", { both: true }); k.quad(v(Q, H), v(W, H), v(W, e + 1), v(Q, e), "#57565e", { both: true });
    k.lod(1); for (let j = 1; j < 5; j++) { const y = H + j * 1.1; k.beam(A[0], y, A[1] - 0.12, B[0], y, B[1] - 0.12, 0.12, "#59636b"); }
  }
  // the plant on the flat roof by it
  k.lod(1);
  for (let i = 0; i < 6; i++) k.box(-8 + i * 6.2, H, 176.5 - i * 1.6, 3.4, 1.2 + (i % 3) * 0.4, 2.6, i % 2 ? "#cfcec8" : "#bdbdb7", { yaw: 0.25, sat: true });
  link(k, [-2, 135.6], [3.36, 163.9]);
  hang(k, life, "chat", 46, 178, 0, 3, 1.6, g(46, 178)); hang(k, life, "wait", 43, 166, 0.4, 3, 1.4, g(43, 166));
  for (const [x, z] of [[46.5, 187], [40.6, 160.5], [18, 163.6]] as const) { k.patch(x, z); k.place(x, g(x, z), z, 0.3, () => twinLamp(k, life, 4.4)); }
}

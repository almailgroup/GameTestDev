import { Kit, rng, type Col, type Shape, type SignText } from "../Kit";
import type { Hangout } from "../../kuwait/metro/hangouts";
import * as props from "./props";

/**
 * Kuwait's parks, cultural hubs and hangouts (docs/places.md has the references): Al Shaheed Park,
 * the Sheikh Abdullah Al Salem Cultural Centre, the Scientific Center on the Salmiya waterfront,
 * Green Island, the football stadiums with their floodlights, the ferry piers and the ferry, and
 * Failaka's heritage village and ruins.
 *
 * Every piece builds at the origin of the frame it's called in, on the ground (y = 0), its front to
 * +z (unless it says otherwise). What lights up at night and where people gather is written into a
 * `Life` the caller passes: the lamps' heads (for NightLights), the floodlights' heads, and the
 * hangouts (open lawns, café terraces, benches, picnic spots) the crowd can fill.
 */

type V3 = [number, number, number];
type Opt = Shape & { both?: boolean };
type Rnd = () => number;

export interface Life {
  /** street and park lamps' heads, world x, y, z */
  lamps: [number, number, number][];
  /** stadium floodlights' heads, world x, y, z */
  floods: [number, number, number][];
  /** where people gather */
  hangouts: Hangout[];
}
export const newLife = (): Life => ({ lamps: [], floods: [], hangouts: [] });

const TAU = Math.PI * 2;
const PAVING = "#d8cdb6", LAWN = "#6f9a45", LAWN2 = "#7ea64f", STONE = "#cdbf9f", WHITE = "#f1efe8";
const LAMP = "#fff1cf", COOL = "#eef4ff", WATER = "#2f6478", TIMBER = "#9a7552", STEEL = "#8d9499", GLASS = "#5f8aa3";
const MUD = "#c7a47a", MUD2 = "#b8946a", MUD3 = "#d2b38b", BEAM = "#6b4a30";

// ---- small helpers ---------------------------------------------------------------------------------

/** a flat face, facing up: centre x, z; w along x, d along z; at height y */
function flat(k: Kit, x: number, y: number, z: number, w: number, d: number, col: Col, o?: Opt): void {
  k.quad([x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2], col, o);
}

/** a flat disc (or a slice of one, a0 … a1, from +z towards +x), facing up */
function disc(k: Kit, x: number, y: number, z: number, r: number, col: Col, seg = 16, r0 = 0, a0 = 0, a1 = TAU, o?: Opt): void {
  for (let i = 0; i < seg; i++) {
    const t0 = a0 + (a1 - a0) * i / seg, t1 = a0 + (a1 - a0) * (i + 1) / seg;
    const p = (t: number, rr: number): V3 => [x + Math.sin(t) * rr, y, z + Math.cos(t) * rr];
    if (r0 <= 0) k.tri([x, y, z], p(t0, r), p(t1, r), col, o);
    else k.quad(p(t0, r0), p(t0, r), p(t1, r), p(t1, r0), col, o);
  }
}

/** a flat band along a line of points (x, z), `w` wide, at height y */
function ribbon(k: Kit, pts: [number, number][], w: number, y: number, col: Col, o?: Opt): void {
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1]!, [bx, bz] = pts[i]!;
    const nx = (i > 1 ? bx - pts[i - 2]![0] : bx - ax), nz = (i > 1 ? bz - pts[i - 2]![1] : bz - az), l0 = Math.hypot(nx, nz) || 1;
    const mx = (i < pts.length - 1 ? pts[i + 1]![0] - ax : bx - ax), mz = (i < pts.length - 1 ? pts[i + 1]![1] - az : bz - az), l1 = Math.hypot(mx, mz) || 1;
    // (each end turned to the mean of the segments it joins, so the band has no gaps at its bends)
    const ux = -nz / l0 * w / 2, uz = nx / l0 * w / 2, vx = -mz / l1 * w / 2, vz = mx / l1 * w / 2;
    k.quad([ax - ux, y, az - uz], [bx - vx, y, bz - vz], [bx + vx, y, bz + vz], [ax + ux, y, az + uz], col, { both: true, ...o });
  }
}

/** a wall (or a fence, a kerb) from (ax, az) to (bx, bz): `t` thick, from y0 up h; solid if asked */
function wall(k: Kit, ax: number, az: number, bx: number, bz: number, y0: number, h: number, t: number, col: Col, solid = true, o?: Shape): void {
  const len = Math.hypot(bx - ax, bz - az);
  if (len < 0.05) return;
  k.place((ax + bx) / 2, 0, (az + bz) / 2, Math.atan2(-(bz - az), bx - ax), () => {
    // (the frame's x runs from a to b)
    k.box(0, y0, 0, len, h, t, col, o);
    if (solid) k.solid(0, 0, len, t, y0, y0 + h);
  });
}

/** a lamp post `h` high at (x, z) of the frame; its head written down */
function lamp(k: Kit, life: Life, x: number, z: number, h = 5, col = "#5d6a70"): void {
  k.lod(1);
  k.beam(x, 0, z, x, h, z, 0.14, col);
  k.box(x, h, z, 0.5, 0.42, 0.5, LAMP, { night: 1 });
  k.lod(0);
  const p = k.toWorld(x, h + 0.2, z);
  life.lamps.push([p.x, p.y, p.z]);
}

/** somewhere people gather, at (x, z) of the frame, facing `turn` from the frame's own +z */
function hang(k: Kit, life: Life, kind: Hangout["kind"], x: number, z: number, turn = 0, room = 2, r = 1.2): void {
  const p = k.toWorld(x, 0, z);
  life.hangouts.push({ kind, x: p.x, y: p.y, z: p.z, heading: k.yaw + turn, r, room });
}

/** a bench at (x, z), facing `turn` from +z, with its seat written down */
function bench(k: Kit, life: Life, x: number, z: number, turn: number): void {
  k.place(x, 0, z, turn, () => { props.bench(k); hang(k, life, "sit", 0, 0.1, 0, 2, 0.8); });
}

/** a few café tables with plastic chairs round them, and the seats written down */
function terrace(k: Kit, life: Life, x: number, z: number, cols: number, rows: number, rnd: Rnd, chair = "#e9e6dc"): void {
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const tx = x + (i - (cols - 1) / 2) * 3, tz = z + (j - (rows - 1) / 2) * 3;
    k.place(tx, 0, tz, rnd() * 0.4, () => {
      props.plasticTable(k);
      for (const [cx, cz, a] of [[0, 0.75, Math.PI], [0, -0.75, 0]] as const) k.place(cx, 0, cz, a, () => props.plasticChair(k, chair));
      hang(k, life, "sit", 0, 0.75, Math.PI, 1, 0.5);
      hang(k, life, "sit", 0, -0.75, 0, 1, 0.5);
    });
  }
}

/** a palm at (x, z) */
function palm(k: Kit, x: number, z: number, h: number, seed: number, kind: "date" | "fan" = "date"): void {
  k.place(x, 0, z, 0, () => props.datePalm(k, h, seed, kind));
}

/** a sign board on two posts, its face to +z */
function board(k: Kit, x: number, z: number, w: number, text: SignText, y = 0.8): void {
  k.lod(1);
  for (const s of [-1, 1]) k.box(x + s * (w / 2 - 0.15), 0, z, 0.12, y + 0.9, 0.12, "#4d5459");
  k.sign(x, y, z, w, 0.9, { ...text, style: "plate", bg: "#1f4f7a", fg: "#ffffff" }, { double: true });
}

/** a smooth curved face, as a strip of quads: `at(u, v)` gives the point at u, v (0 … 1 each) */
function surface(k: Kit, nu: number, nv: number, at: (u: number, v: number) => V3, col: Col, o?: Opt): void {
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    k.quad(at(i / nu, j / nv), at((i + 1) / nu, j / nv), at((i + 1) / nu, (j + 1) / nv), at(i / nu, (j + 1) / nv), col, { both: true, ...o });
  }
}

// ---- Al Shaheed Park -------------------------------------------------------------------------------

/**
 * Al Shaheed Park: a long strip of gardens curving along the ring road at the old town's edge
 * (Kuwait's largest urban park, between Soor Street and the First Ring Road). Built in the world's
 * own frame (call it in a frame at (0, y, 0) unturned): `strip` is its ground, a list of
 * [z, x west, x east] from north to south. From the north tip a steel portal frames Al Hamra
 * Tower; then the Remembrance Museum, a reflecting lake, the botanical garden with the Habitat
 * Museum, contemporary sculptures, a second lake with a café, open lawns for picnics, and the
 * open-air amphitheatre at the south end. A jogging track and a walking path wind its length.
 */
export function shaheedPark(k: Kit, strip: readonly (readonly [number, number, number])[], life: Life, seed = 1): void {
  const steps = shaheedParkSteps(k, strip, life, seed);
  while (!steps.next().done) { /* all in one go */ }
}

/** Al Shaheed Park (see `shaheedPark`), built a part at a time: it stops after each (for `Kit.steps`) */
export function* shaheedParkSteps(k: Kit, strip: readonly (readonly [number, number, number])[], life: Life, seed = 1): Generator<void, void, unknown> {
  const rnd = rng(seed), n = strip.length;
  const zOf = (i: number) => strip[i]![0], c = (z: number) => lerpStrip(strip, z, 1) / 2 + lerpStrip(strip, z, 2) / 2;
  const hw = (z: number) => (lerpStrip(strip, z, 2) - lerpStrip(strip, z, 1)) / 2;
  const z0 = zOf(0), z1 = zOf(n - 1);
  // the ground: paving round the edge, lawn inside
  k.lod(0);
  for (let i = 1; i < n; i++) {
    const [za, wa, ea] = strip[i - 1]!, [zb, wb, eb] = strip[i]!;
    k.quad([wa, 0.012, za], [wb, 0.012, zb], [eb, 0.012, zb], [ea, 0.012, za], PAVING);
    const ia = Math.min(2, (ea - wa) / 2 - 0.1), ib = Math.min(2, (eb - wb) / 2 - 0.1);
    k.quad([wa + ia, 0.022, za], [wb + ib, 0.022, zb], [eb - ib, 0.022, zb], [ea - ia, 0.022, za], i % 2 ? LAWN : LAWN2);
  }
  yield;
  // the winding jogging track (rubber red) and the walking path (pale stone)
  const track: [number, number][] = [], walk: [number, number][] = [];
  for (let z = z0 + 6; z <= z1 - 6; z += 3) {
    const h = Math.max(0, hw(z) - 4.5);
    track.push([c(z) + h * 0.8 * Math.sin((z - z0) / 22), z]);
    walk.push([c(z) - h * 0.75 * Math.sin((z - z0) / 29 + 1.3), z]);
  }
  ribbon(k, track, 2.2, 0.034, "#b5543c");
  ribbon(k, walk, 2.6, 0.03, "#e4d9c2");
  for (let i = 4; i < track.length; i += 10) {
    const [x, z] = track[i]!;
    k.place(x, 0, z, 0, () => hang(k, life, "stroll", 0, 0, 0, 3, 10));
  }
  yield;
  // lamps along the walk, palms down the edges
  for (let i = 3; i < walk.length; i += 7) { const [x, z] = walk[i]!; lamp(k, life, x + 1.8, z, 4.6); }
  for (let z = z0 + 10, n = 0; z < z1 - 6; z += 13) {
    for (const s of [-1, 1]) {
      const x = c(z) + s * (hw(z) - 1.1);
      if (hw(z) > 6) palm(k, x, z, 6 + rnd() * 2.5, Math.floor(rnd() * 1e6), s > 0 ? "fan" : "date");
    }
    if (++n % 12 === 0) yield;
  }
  const wide = (z: number) => hw(z) * 2;

  yield;
  // the north tip: a corten portal framing Al Hamra Tower to the north, and a step to stand on
  {
    const z = z0 + 14, x = c(z);
    k.place(x, 0, z, Math.PI, () => {
      k.lod(0);
      for (const s of [-1, 1]) { k.box(s * 5, 0, 0, 1.1, 11, 1.1, "#8a4b2a"); k.solid(s * 5, 0, 1.1, 1.1, 0, 11); }
      k.box(0, 11, 0, 11.1, 1.2, 1.1, "#8a4b2a");
      k.lod(1);
      k.box(0, 0, -3.5, 8, 0.35, 3, STONE);
      k.solid(0, -3.5, 8, 3, 0, 0.35);
      k.lod(2);
      k.sign(0, 0.5, -5.1, 3.4, 0.7, { ar: "حديقة الشهيد", en: "Al Shaheed Park", style: "plate", bg: "#2f4f3a", fg: "#ffffff" }, { double: true });
      hang(k, life, "wait", -1.5, -3.5, 0, 3, 2);
      hang(k, life, "chat", 3, -6, 0, 3, 1);
    });
  }
  // the Remembrance Museum: a low pavilion under a green roof, its glass front to the path
  {
    const z = z0 + 36, w = Math.min(30, wide(z) - 10), x = c(z);
    k.place(x, 0, z, 0, () => {
      k.lod(0);
      k.box(0, 0, 0, w, 4.2, 14, "#cfc5b0");
      k.solid(0, 0, w, 14, 0, 4.2);
      k.quad([-w / 2 - 0.5, 4.2, 7.5], [w / 2 + 0.5, 4.2, 7.5], [w / 2 + 0.5, 4.6, -7.5], [-w / 2 - 0.5, 4.6, -7.5], "#5f8a3e");
      k.lod(1);
      k.quad([-w / 2 + 1, 0.3, 7.03], [w / 2 - 1, 0.3, 7.03], [w / 2 - 1, 3.6, 7.03], [-w / 2 + 1, 3.6, 7.03], GLASS, { gloss: 0.8, night: 0.5 });
      for (let i = 0; i <= 8; i++) k.box(-w / 2 + 1 + (w - 2) * i / 8, 0.3, 7.08, 0.12, 3.3, 0.1, "#3c3f42");
      k.lod(2);
      k.sign(0, 4.7, 7.3, 8, 0.9, { ar: "متحف الذكرى", en: "Remembrance Museum", style: "plate", bg: "#20262b", fg: "#e9e2cf" });
      hang(k, life, "browse", 0, 8.6, Math.PI, 3, 2);
    });
  }
  yield;
  // the first lake: still water reflecting the towers, a stone rim, benches round it
  lake(k, life, c(z0 + 64), z0 + 64, Math.min(13, hw(z0 + 64) - 5), 9, rnd);
  yield;
  // the botanical garden: beds of flowers in rows, shrubs, shade trees, a glasshouse
  {
    const za = z0 + 82, zb = z0 + 122, cols = ["#c9405a", "#e0a43a", "#8e5fb0", "#f2efe6", "#d96a3a"];
    for (let z = za; z < zb; z += 5) {
      const h = hw(z) - 7;
      for (let x = -h; x < h - 2; x += 5.5) {
        const bx = c(z) + x + 1.4;
        k.lod(1);
        k.box(bx, 0, z, 3.4, 0.28, 2.6, "#8a6a4a");
        k.box(bx, 0.28, z, 3.1, 0.12, 2.3, cols[Math.floor(rnd() * cols.length)]!);
        if (rnd() < 0.35) k.place(bx + 1.2, 0.3, z, 0, () => props.shrub(k, Math.floor(rnd() * 1e6)));
      }
      if ((z - za) % 10 === 5) yield;
    }
    yield;
    for (let z = za + 3; z < zb; z += 11) for (const s of [-1, 1]) k.place(c(z) + s * (hw(z) - 4), 0, z, rnd() * 6, () => props.shadeTree(k, Math.floor(rnd() * 1e6), "garden"));
    // the glasshouse
    const z = (za + zb) / 2 + 2, x = c(z) + hw(z) * 0.32;
    k.place(x, 0, z, 0.2, () => {
      k.lod(0);
      k.box(0, 0, 0, 9, 0.4, 7, STONE);
      surface(k, 8, 1, (u, v) => { const a = Math.PI * u; return [Math.cos(a) * 4.3, 0.4 + Math.sin(a) * 4.2, -3.4 + v * 6.8]; }, "#9fc4cf", { gloss: 0.9, night: 0.3 });
      k.solid(0, 0, 9, 7, 0, 4.5);
      hang(k, life, "browse", 0, 4.6, Math.PI, 2, 1.5);
    });
    for (let i = 0; i < 2; i++) { const zz = za + 8 + i * 22; k.place(c(zz) - hw(zz) * 0.3, 0, zz, 0, () => hang(k, life, "stroll", 0, 0, 0, 3, 6)); }
  }
  yield;
  // the Habitat Museum, half sunk under its garden
  {
    const z = z0 + 132, w = Math.min(24, wide(z) - 12), x = c(z) - 2;
    k.place(x, 0, z, Math.PI / 2 * 0, () => {
      k.lod(0);
      k.box(0, 0, 0, w, 3.4, 10, "#b8ae98");
      k.solid(0, 0, w, 10, 0, 3.4);
      k.quad([-w / 2, 3.4, 5], [w / 2, 3.4, 5], [w / 2, 3.4, -5], [-w / 2, 3.4, -5], "#668f42");
      k.lod(1);
      k.quad([w / 2 + 0.03, 0.3, -4], [w / 2 + 0.03, 0.3, 4], [w / 2 + 0.03, 3, 4], [w / 2 + 0.03, 3, -4], GLASS, { gloss: 0.8, night: 0.5 });
      k.lod(2);
      k.sign(w / 2 + 0.12, 3.5, 0, 6, 0.8, { ar: "متحف الموائل", en: "Habitat Museum", style: "plate", bg: "#20262b", fg: "#e9e2cf" }, { yaw: Math.PI / 2 });
      hang(k, life, "browse", w / 2 + 1.6, 0, -Math.PI / 2, 2, 1.5);
    });
  }
  yield;
  // contemporary sculptures: a twisting steel ribbon, stacked cubes, a ring
  sculpture(k, c(z0 + 146) + hw(z0 + 146) * 0.35, z0 + 146, 0, rnd);
  sculpture(k, c(z0 + 112) - hw(z0 + 112) * 0.45, z0 + 112, 1, rnd);
  sculpture(k, c(z0 + 190) + hw(z0 + 190) * 0.4, z0 + 190, 2, rnd);
  yield;
  // the second lake, and a café terrace by it
  {
    const z = z0 + 160;
    lake(k, life, c(z) - 3, z, Math.min(10, hw(z) - 6), 7, rnd);
    const tz = z + 10, tx = c(tz) + hw(tz) * 0.42;
    k.place(tx, 0, tz, -Math.PI / 2, () => {
      k.lod(0);
      k.box(0, 0, -3, 5, 2.8, 3.4, "#f1ece0");
      k.solid(0, -3, 5, 3.4, 0, 2.8);
      k.lod(1);
      k.box(0, 2.8, -2.6, 6, 0.16, 4.4, "#3f6b52");
      k.quad([-2.3, 1, -1.29], [2.3, 1, -1.29], [2.3, 2.3, -1.29], [-2.3, 2.3, -1.29], "#ffd9a0", { night: 0.7 });
      k.lod(2);
      k.sign(0, 2.98, -0.4, 3, 0.55, { ar: "مقهى الحديقة", en: "Park Café", style: "shop", bg: "#3f6b52", fg: "#ffffff" });
      hang(k, life, "queue", 0, -0.3, Math.PI, 3);
    });
    terrace(k, life, tx - 5, tz, 2, 2, rnd);
  }
  yield;
  // open lawns for picnics: families sit out on the grass after sunset
  for (const z of [z0 + 178, z0 + 198, z0 + 112 - 20 + 0]) {
    if (z > z1 - 30) continue;
    k.place(c(z) - hw(z) * 0.25, 0, z, rnd() * 6, () => { hang(k, life, "chat", 0, 0, 0, 4, 1.6); hang(k, life, "sit", 3, 2, 2, 3, 1); });
  }
  for (let z = z0 + 20; z < z1 - 26; z += 26) bench(k, life, c(z) + (hw(z) - 3.2), z, -Math.PI / 2);
  for (let z = z0 + 33; z < z1 - 26; z += 26) bench(k, life, c(z) - (hw(z) - 3.2), z, Math.PI / 2);
  yield;
  // the open-air amphitheatre at the south end: grass terraces in a half ring round a stage
  {
    const zs = z1 - 7, x = c(zs), R = Math.min(19, hw(zs - 10) + 4);
    k.place(x, 0, zs, Math.PI, () => {
      // (its own +z points north, up the terraces)
      k.lod(0);
      disc(k, 0, 0.6, 0, 5.5, STONE, 10, 0, -Math.PI / 2, Math.PI / 2);
      k.box(0, 0, -0.6, 11, 0.6, 1.2, STONE);
      k.solid(0, 1.2, 11, 3, 0, 0.6);
      for (let t = 0; t < 5; t++) {
        const r0 = 7.5 + t * 2.4, r1 = r0 + 2.4, y = 0.35 * (t + 1);
        if (r1 > R) break;
        disc(k, 0, y, 0, r1, t % 2 ? LAWN : "#88ad5a", 12, r0, -Math.PI / 2 + 0.25, Math.PI / 2 - 0.25);
        for (let i = 0; i < 6; i++) {
          const a = -Math.PI / 2 + 0.25 + (Math.PI - 0.5) * (i + 0.5) / 6, rm = (r0 + r1) / 2;
          k.solid(Math.sin(a) * rm, Math.cos(a) * rm, (r0 + r1) * Math.PI / 12, 2.4, 0, y, a);
        }
        k.place(0, 0, 0, 0, () => hang(k, life, "sit", 0, (r0 + r1) / 2, Math.PI, 6, 3));
      }
      lamp(k, life, -6.5, 0.5, 6);
      lamp(k, life, 6.5, 0.5, 6);
    });
  }
}

/** a strip's west (1) or east (2) edge at z, between its stations */
export function lerpStrip(strip: readonly (readonly [number, number, number])[], z: number, k: 1 | 2): number {
  if (z <= strip[0]![0]) return strip[0]![k];
  for (let i = 1; i < strip.length; i++) {
    const a = strip[i - 1]!, b = strip[i]!;
    if (z <= b[0]) return a[k] + (b[k] - a[k]) * (z - a[0]) / (b[0] - a[0] || 1);
  }
  return strip[strip.length - 1]![k];
}

/** a reflecting lake: still water in a stone rim, benches round it */
function lake(k: Kit, life: Life, x: number, z: number, rx: number, rz: number, rnd: Rnd): void {
  if (rx < 3) return;
  k.place(x, 0, z, 0, () => {
    const seg = 20, p = (t: number, s: number): V3 => [Math.sin(t) * rx * s, 0, Math.cos(t) * rz * s];
    k.lod(0);
    for (let i = 0; i < seg; i++) {
      const t0 = i / seg * TAU, t1 = (i + 1) / seg * TAU;
      const a = p(t0, 1), b = p(t1, 1), a2 = p(t0, 1.12), b2 = p(t1, 1.12);
      k.tri([0, 0.05, 0], [a[0], 0.05, a[2]], [b[0], 0.05, b[2]], WATER, { gloss: 0.95 });
      k.quad([a[0], 0.3, a[2]], [a2[0], 0.3, a2[2]], [b2[0], 0.3, b2[2]], [b[0], 0.3, b[2]], STONE);
      k.quad([a[0], 0.05, a[2]], [b[0], 0.05, b[2]], [b[0], 0.3, b[2]], [a[0], 0.3, a[2]], "#a89c82", { both: true });
      // (the rim keeps you out of the water)
      const mx = (a[0] + b[0] + a2[0] + b2[0]) / 4, mz = (a[2] + b[2] + a2[2] + b2[2]) / 4;
      k.solid(mx, mz, Math.hypot(b[0] - a[0], b[2] - a[2]) + 0.2, 0.7, 0, 0.5, Math.atan2(-(b[2] - a[2]), b[0] - a[0]));
    }
    // a jet of water in the middle
    k.lod(1);
    k.cyl(0, 0.05, 0, 0.25, 2.6, "#dcefff", { top: 0.05, seg: 6, caps: false });
    k.lod(0);
    for (const t of [0.25, 0.75, 1.25, 1.75]) {
      const q = p(t * Math.PI, 1.12), d = 2.2;
      const bx = q[0] + Math.sin(t * Math.PI) * d, bz = q[2] + Math.cos(t * Math.PI) * d;
      if (rnd() < 0.85) bench(k, life, bx, bz, t * Math.PI + Math.PI);
    }
    hang(k, life, "stroll", 0, 0, 0, 4, Math.max(rx, rz) * 1.25);
  });
}

/** contemporary sculpture: 0 a twisting steel ribbon, 1 stacked cubes, 2 a broken ring */
function sculpture(k: Kit, x: number, z: number, kind: number, rnd: Rnd): void {
  k.place(x, 0, z, rnd() * TAU, () => {
    k.lod(0);
    k.box(0, 0, 0, 4.2, 0.4, 4.2, "#d7d0c2");
    k.solid(0, 0, 4.2, 4.2, 0, 0.4);
    if (kind === 0) {
      surface(k, 14, 1, (u, v) => { const a = u * Math.PI * 1.5; return [Math.cos(a) * (0.6 + v * 1.1), 0.4 + u * 7, Math.sin(a) * (0.6 + v * 1.1)]; }, "#c9ccd0", { gloss: 0.9 });
      k.solid(0, 0, 2.6, 2.6, 0.4, 7.4);
    } else if (kind === 1) {
      const cols = ["#c8102e", "#f2efe6", "#1f6f4a", "#202020"];
      let y = 0.4;
      for (let i = 0; i < 4; i++) { const s = 2.4 - i * 0.4; k.box((rnd() - 0.5) * 0.6, y, (rnd() - 0.5) * 0.6, s, s, s, cols[i]!, { yaw: rnd() * 1.5 }); y += s; }
      k.solid(0, 0, 2.6, 2.6, 0.4, y);
    } else {
      for (let i = 0; i < 16; i++) {
        const a0 = 0.35 + (TAU - 0.7) * i / 16, a1 = 0.35 + (TAU - 0.7) * (i + 1) / 16, R = 3;
        k.beam(Math.sin(a0) * R * 0.5, 3.6 + Math.cos(a0) * R, 0, Math.sin(a1) * R * 0.5, 3.6 + Math.cos(a1) * R, 0, 0.45, "#b88a3a", { gloss: 0.7 });
      }
      k.solid(0, 0, 2, 1, 0.4, 6.6);
    }
  });
}

// ---- Sheikh Abdullah Al Salem Cultural Centre ------------------------------------------------------

const MUSEUMS: { ar: string; en: string; tone: string }[] = [
  { ar: "متحف الفضاء", en: "Space Museum", tone: "#2a3f6e" },
  { ar: "متحف العلوم", en: "Science Museum", tone: "#2c6a74" },
  { ar: "متحف التاريخ الطبيعي", en: "Natural History Museum", tone: "#5f6b2c" },
  { ar: "متحف العلوم العربية الإسلامية", en: "Arabic Islamic Science Museum", tone: "#7a4b2a" },
];

/**
 * The Sheikh Abdullah Al Salem Cultural Centre: four museums (Space, Science, Natural History, Arabic
 * Islamic Science) in angular, faceted halls of pale precast lattice, each with a glass-clad wing
 * reaching out at its front end, joined along a central canopy spine, round a public realm of
 * paving, water and palms. `w` along x (the halls in a row), `d` deep; its front (+z) to the road.
 */
export function culturalCentre(k: Kit, w: number, d: number, life: Life, seed = 7): void {
  const rnd = rng(seed), hall = (w - 14) / 4, bd = d * 0.46, zc = -d / 2 + bd / 2 + 3;
  k.lod(0);
  flat(k, 0, 0.02, 0, w, d, PAVING);
  k.solid(0, 0, w, d, -0.5, 0.02);
  // the spine: a long canopy on slender columns, in front of the halls
  const zs = zc + bd / 2 + 4.5;
  k.box(0, 7.2, zs, w - 6, 0.35, 7, "#e9e6df");
  k.lod(1);
  for (let x = -w / 2 + 4; x <= w / 2 - 4; x += 8) for (const s of [-1, 1]) k.beam(x, 0, zs + s * 3, x + s * 0.6, 7.2, zs + s * 3, 0.22, "#d9d6cf");
  for (let x = -w / 2 + 6; x < w / 2 - 6; x += 3) k.box(x, 7.55, zs, 0.18, 0.5, 7, "#cfcac0");
  MUSEUMS.forEach((m, i) => {
    const x = -w / 2 + 3 + hall / 2 + i * (hall + 2.7);
    k.place(x, 0, zc, 0, () => facetedHall(k, life, hall, bd, 12 + (i % 2) * 4, m, rnd));
  });
  // the public realm, in front: a long pool, lawns, palms, benches
  const zf = zs + 3.5 + (d / 2 - zs - 3.5) / 2, fd = d / 2 - zs - 3.5;
  k.lod(0);
  if (fd > 8) {
    flat(k, 0, 0.05, zf, w * 0.5, Math.min(5, fd * 0.3), WATER, { gloss: 0.95 });
    for (const s of [-1, 1]) { flat(k, s * w * 0.34, 0.04, zf, w * 0.22, fd * 0.6, LAWN); k.solid(0, zf + s * (Math.min(5, fd * 0.3) / 2 + 0.2), w * 0.5, 0.4, 0, 0.35); }
    k.box(0, 0, zf, w * 0.5 + 0.6, 0.3, Math.min(5, fd * 0.3) + 0.6, STONE);
    for (let x = -w * 0.42; x <= w * 0.42; x += 9) if (Math.abs(x) > w * 0.27) palm(k, x, zf, 7 + rnd() * 2, Math.floor(rnd() * 1e6), "fan");
    for (let x = -w * 0.2; x <= w * 0.2; x += 10) bench(k, life, x, zf + Math.min(5, fd * 0.3) / 2 + 1.6, 0);
    hang(k, life, "stroll", 0, zf, 0, 8, w * 0.4);
    hang(k, life, "chat", -w * 0.3, zf, 0, 3, 1.2);
    hang(k, life, "chat", w * 0.3, zf - 2, 0, 3, 1.2);
  }
  // the Space Museum's rocket and the planetarium's dome, the Islamic Science Museum's astrolabe
  const x0 = -w / 2 + 3 + hall / 2, x3 = x0 + 3 * (hall + 2.7);
  k.place(x0 - hall * 0.28, 0, zs + 6.5, 0, () => {
    k.lod(0);
    k.cyl(0, 0, 0, 1.4, 20, WHITE, { seg: 10 });
    k.cyl(0, 20, 0, 1.4, 5, "#c8102e", { top: 0.05, seg: 10 });
    for (let i = 0; i < 4; i++) { const a = i / 4 * TAU; k.place(Math.sin(a) * 1.6, 0, Math.cos(a) * 1.6, a, () => k.box(0, 0, 0, 0.15, 4, 1.8, "#3b4a6b")); }
    k.solid(0, 0, 3, 3, 0, 25);
  });
  k.place(x0 + hall * 0.25, 0, zc - bd / 2 - 0.5, 0, () => { k.lod(0); k.ball(0, 6, 0, 7, "#d9dde2", { to: 0.5, seg: 14, gloss: 0.6 }); k.solid(0, 0, 9, 9, 0, 12); });
  k.place(x3, 0, zs + 7, 0, () => {
    k.lod(1);
    k.box(0, 0, 0, 3, 0.6, 3, STONE);
    for (let i = 0; i < 3; i++) k.place(0, 3.4, 0, i * 1.05, () => {
      for (let j = 0; j < 14; j++) {
        const a0 = j / 14 * TAU, a1 = (j + 1) / 14 * TAU;
        k.beam(Math.sin(a0) * 2.6, Math.cos(a0) * 2.6, 0, Math.sin(a1) * 2.6, Math.cos(a1) * 2.6, 0, 0.14, "#c9a24a", { gloss: 0.8 });
      }
    });
    k.solid(0, 0, 3, 3, 0, 6.2);
  });
  // the name, at the gate
  k.place(0, 0, d / 2 - 2, 0, () => {
    k.lod(0);
    k.box(0, 0, 0, 16, 1.6, 1.2, "#e9e6df");
    k.solid(0, 0, 16, 1.2, 0, 1.6);
    k.lod(1);
    k.sign(0, 0.2, 0.62, 15, 1.2, { ar: "مركز الشيخ عبدالله السالم الثقافي", en: "Sheikh Abdullah Al Salem Cultural Centre", style: "plate", bg: "#e9e6df", fg: "#2b2e32" });
  });
}

/** one of the centre's museums: a faceted hall, high at its back, with a glass wing at its front */
function facetedHall(k: Kit, life: Life, w: number, d: number, h: number, m: { ar: string; en: string; tone: string }, rnd: Rnd): void {
  const hw = w / 2, hd = d / 2, lo = h * 0.55, skew = (rnd() - 0.5) * 3;
  k.lod(0);
  // the walls: the roof folds down from a ridge at the back to the front edge, off square
  const A: V3 = [-hw, 0, -hd], B: V3 = [hw, 0, -hd], C: V3 = [hw, 0, hd], D: V3 = [-hw, 0, hd];
  const At: V3 = [-hw, h, -hd], Bt: V3 = [hw, h + 2, -hd], Ct: V3 = [hw, lo, hd], Dt: V3 = [-hw, lo + 1.5, hd];
  const mid: V3 = [skew, h + 3.5, -hd * 0.1];
  const cream = "#e4ddcf", shade = "#d3cbbb";
  k.quad(B, A, At, Bt, shade);
  k.quad(D, C, Ct, Dt, cream);
  k.quad(C, B, Bt, Ct, shade);
  k.quad(A, D, Dt, At, cream);
  k.tri(At, Dt, mid, "#ece7dc");
  k.tri(Dt, Ct, mid, "#f2eee6");
  k.tri(Ct, Bt, mid, "#e2dccf");
  k.tri(Bt, At, mid, "#d9d2c3");
  k.solid(0, 0, w, d, 0, lo);
  k.solid(0, -hd / 2, w, d / 2, lo, h);
  // the lattice: diagonals across the long faces
  k.lod(2);
  for (const z of [-hd - 0.06, hd + 0.06]) for (let i = 0; i < 6; i++) {
    const x0 = -hw + (w * i) / 6, x1 = x0 + w / 6, top = z > 0 ? lo : h;
    k.beam(x0, 0.3, z, x1, top - 0.3, z, 0.18, "#bdb4a2");
    k.beam(x1, 0.3, z, x0, top - 0.3, z, 0.18, "#bdb4a2");
  }
  // the glass wing, reaching forward
  k.lod(0);
  const gw = w * 0.42, gx = hw - gw / 2 - 1, gd = 7;
  k.quad([gx - gw / 2, 0, hd + gd], [gx + gw / 2, 0, hd + gd], [gx + gw / 2, 6, hd + gd * 0.6], [gx - gw / 2, 6, hd + gd * 0.6], GLASS, { gloss: 0.9, night: 0.55, both: true });
  k.quad([gx - gw / 2, 6, hd + gd * 0.6], [gx + gw / 2, 6, hd + gd * 0.6], [gx + gw / 2, lo + 1, hd], [gx - gw / 2, lo + 1, hd], "#7aa1b8", { gloss: 0.9, both: true });
  for (const s of [-1, 1]) k.quad([gx + s * gw / 2, 0, hd], [gx + s * gw / 2, 0, hd + gd], [gx + s * gw / 2, 6, hd + gd * 0.6], [gx + s * gw / 2, lo + 1, hd], GLASS, { gloss: 0.9, night: 0.4, both: true });
  k.solid(gx, hd + gd / 2, gw, gd, 0, 6);
  k.lod(1);
  k.box(gx, 0, hd + gd + 0.01, 3, 2.6, 0.12, m.tone, { night: 0.2 });
  k.sign(gx, 6.6, hd + gd * 0.6 + 0.2, Math.min(gw, 12), 1, { ar: m.ar, en: m.en, style: "plate", bg: m.tone, fg: "#ffffff" });
  hang(k, life, "browse", gx, hd + gd + 1.6, Math.PI, 3, 1.8);
}

// ---- The Scientific Center --------------------------------------------------------------------------

/**
 * The Scientific Center on the Salmiya waterfront: the aquarium's long hall under a curved roof, a
 * white sail rising from its seaward corner, swooping fabric canopies at the doors, the IMAX
 * theatre's drum, Discovery Place, and a timber boardwalk along the shore with the old dhows moored
 * at it. `w` along the shore (x), `d` deep: the front (+z) faces the road, the boardwalk runs along
 * −z, `deck` metres wide, out over the water.
 */
export function scientificCenter(k: Kit, w: number, d: number, deck: number, life: Life, seed = 11): void {
  const rnd = rng(seed), hd = d / 2;
  k.lod(0);
  flat(k, 0, 0.03, 0, w, d, PAVING);
  k.solid(0, 0, w, d, -0.6, 0.03);
  // the aquarium: a long hall under a barrel roof
  const ax = -w * 0.18, aw = w * 0.42, ad = d * 0.5, az = -hd + ad / 2 + 3, ah = 9;
  k.place(ax, 0, az, 0, () => {
    k.box(0, 0, 0, aw, ah, ad, "#e6dfd0");
    k.solid(0, 0, aw, ad, 0, ah + 4);
    surface(k, 10, 1, (u, v) => { const a = Math.PI * u; return [-aw / 2 - 0.4 + v * (aw + 0.8), ah + Math.sin(a) * 4.5, Math.cos(a) * (ad / 2 + 0.4)]; }, "#f3f1ea");
    for (const s of [-1, 1]) surface(k, 10, 1, (u, v) => { const a = Math.PI * u; return [s * (aw / 2 + 0.4), ah + Math.sin(a) * 4.5 * v, Math.cos(a) * (ad / 2 + 0.4)]; }, "#e2ddd2");
    // bands of blue glass down its front, lit at night
    k.lod(1);
    for (let i = 0; i < 5; i++) k.quad([-aw / 2 + 2 + i * (aw - 4) / 5, 1, ad / 2 + 0.03], [-aw / 2 + 2 + (i + 0.7) * (aw - 4) / 5, 1, ad / 2 + 0.03], [-aw / 2 + 2 + (i + 0.7) * (aw - 4) / 5, 7, ad / 2 + 0.03], [-aw / 2 + 2 + i * (aw - 4) / 5, 7, ad / 2 + 0.03], "#3f7fa6", { gloss: 0.8, night: 0.5 });
    k.lod(1);
    k.sign(0, ah - 2.4, ad / 2 + 0.1, 14, 1.4, { ar: "المركز العلمي", en: "The Scientific Center", style: "plate", bg: "#f3f1ea", fg: "#1f4f7a" });
  });
  // the sail: a tall curved white fin at the seaward corner
  k.place(ax - aw / 2 + 2, 0, -hd + 4, 0, () => {
    k.lod(0);
    surface(k, 10, 4, (u, v) => {
      const y = u * 30, span = (1 - u) * 16, bend = Math.sin(u * Math.PI) * 3.5;
      return [v * span - span * 0.15, y, -Math.sin(v * Math.PI) * 2.5 - bend * v];
    }, WHITE, { gloss: 0.2 });
    k.beam(0, 0, 0, 0, 30.5, 0, 0.5, "#cfd3d6");
    k.solid(0, 0, 2, 2, 0, 30);
  });
  // fabric canopies at the doors
  for (let i = 0; i < 3; i++) k.place(ax - aw / 3 + i * aw / 3, 0, az + ad / 2 + 5, 0, () => {
    k.lod(1);
    k.cyl(0, 3.2, 0, 4.2, 3.4, "#fbfaf6", { top: 0.15, seg: 8, caps: false });
    k.cyl(0, 3.2, 0, 4.2, 0.2, "#fbfaf6", { seg: 8 });
    for (let j = 0; j < 4; j++) { const a = j / 4 * TAU + 0.4; k.beam(Math.sin(a) * 3.8, 0, Math.cos(a) * 3.8, Math.sin(a) * 3.8, 3.3, Math.cos(a) * 3.8, 0.12, STEEL); }
    k.beam(0, 0, 0, 0, 6.8, 0, 0.18, STEEL);
    hang(k, life, i === 1 ? "queue" : "wait", 0, 2, i === 1 ? Math.PI : 0, 3, 1.5);
  });
  // the IMAX theatre
  const ix = w * 0.2, iz = -hd + 17;
  k.place(ix, 0, iz, 0, () => {
    k.lod(0);
    k.cyl(0, 0, 0, 12, 15, "#d8d0c0", { seg: 18 });
    k.cyl(0, 15, 0, 12.6, 1.4, "#2c3e57", { seg: 18 });
    k.cyl(0, 16.4, 0, 11.5, 1.2, "#e8e3d8", { top: 9, seg: 18 });
    k.solid(0, 0, 18, 18, 0, 17);
    k.lod(1);
    k.sign(0, 9, 12.05, 7, 2, { ar: "آيماكس", en: "IMAX", style: "neon", bg: "#2c3e57", fg: "#ffffff" });
    hang(k, life, "queue", 0, 14, Math.PI, 4);
  });
  // Discovery Place
  const dx = w * 0.4 - 6, dz = -hd + d * 0.55;
  if (dx > ix + 12) k.place(dx, 0, dz, 0, () => {
    k.lod(0);
    k.box(0, 0, 0, 16, 8, 14, "#ece6da");
    k.solid(0, 0, 16, 14, 0, 8);
    k.lod(1);
    const cols = ["#e0a43a", "#2f8fb5", "#c8402e", "#3f9a5a"];
    for (let i = 0; i < 4; i++) k.box(-6 + i * 4, 4.5, 7.05, 3.6, 3, 0.12, cols[i]!, { night: 0.3 });
    k.sign(0, 1, 7.2, 9, 1.2, { ar: "ركن الاكتشاف", en: "Discovery Place", style: "shop", bg: "#2f8fb5", fg: "#ffffff" });
    hang(k, life, "browse", 0, 8.6, Math.PI, 3, 1.8);
  });
  // the boardwalk along the shore, out over the water, with the dhows moored beside it
  k.lod(0);
  const DY = 0.65;
  k.box(0, DY - 0.3, -hd - deck / 2, w, 0.3, deck, TIMBER);
  k.solid(0, -hd - deck / 2, w, deck, -1.4, DY);
  k.lod(1);
  for (let x = -w / 2 + 2; x <= w / 2 - 2; x += 6) for (const z of [-hd - 0.5, -hd - deck + 0.5]) k.box(x, -2.4, z, 0.4, DY + 2.1, 0.4, "#6d5440");
  for (let x = -w / 2; x < w / 2; x += 1.2) k.box(x + 0.6, DY, -hd - deck + 0.2, 1.1, 0.04, 0.06, "#7c5d43");
  k.box(0, DY + 1, -hd - deck + 0.15, w, 0.08, 0.1, STEEL);
  for (let x = -w / 2; x <= w / 2; x += 2) k.box(x, DY, -hd - deck + 0.15, 0.06, 1, 0.06, STEEL);
  k.solid(0, -hd - deck + 0.15, w, 0.3, DY, DY + 1.05);
  k.lod(0);
  for (let x = -w / 2 + 8; x < w / 2 - 4; x += 16) {
    k.place(x, DY, -hd - deck + 1.6, 0, () => lamp(k, life, 0, 0, 4.2));
    bench(k, life, x + 6, -hd - deck + 1.4, Math.PI);
  }
  for (let i = 0; i < 2; i++) k.place(-w * 0.3 + i * w * 0.5, -1.5, -hd - deck - 6, Math.PI / 2 + (rnd() - 0.5) * 0.1, () => props.dhow(k));
  k.place(0, DY, -hd - deck / 2, 0, () => hang(k, life, "stroll", 0, 0, 0, 6, w / 2 - 4));
  k.place(w * 0.3, DY, -hd - deck + 1.2, 0, () => hang(k, life, "wait", 0, 0, Math.PI, 3, 2));
  // palms and the forecourt
  for (let x = -w / 2 + 4; x < w / 2; x += 11) palm(k, x, hd - 3, 7 + rnd() * 2, Math.floor(rnd() * 1e6), "fan");
  for (let x = -w / 2 + 9; x < w / 2; x += 22) k.place(x, 0, hd - 6, 0, () => lamp(k, life, 0, 0, 6));
}

// ---- Green Island -----------------------------------------------------------------------------------

/**
 * Green Island, the round artificial island off the Gulf Road: a seawall round its edge, a promenade
 * inside it under shaded pergolas, lawns, palms and picnic spots, the amphitheatre looking out to
 * sea, a café terrace, a play area, and the 35 m watchtower by the bridge. `edge(a)`: how far its
 * shore is from the middle in each direction (a from +z towards +x); `sea`: the heading (in this
 * frame) the amphitheatre faces; `bridge`: the heading of the bridge from the middle.
 */
export function greenIsland(k: Kit, edge: (a: number) => number, sea: number, bridge: number, life: Life, seed = 21): void {
  const rnd = rng(seed), SEG = 36, Y = 0.35;
  const r = (a: number) => edge(a) - 1.2;
  const at = (a: number, d: number): V3 => [Math.sin(a) * d, Y, Math.cos(a) * d];
  k.lod(0);
  // the ground: lawn in the middle, a ring of paving inside the wall
  for (let i = 0; i < SEG; i++) {
    const a0 = i / SEG * TAU, a1 = (i + 1) / SEG * TAU;
    const p0 = at(a0, r(a0) - 6), p1 = at(a1, r(a1) - 6), q0 = at(a0, r(a0)), q1 = at(a1, r(a1));
    k.tri([0, Y, 0], p0, p1, i % 2 ? LAWN : LAWN2);
    k.quad(p1, p0, q0, q1, PAVING);
    // the seawall: stone down into the water, a parapet on top
    const w0: V3 = [q0[0], -1.6, q0[2]], w1: V3 = [q1[0], -1.6, q1[2]];
    k.quad(w1, w0, [q0[0], Y + 0.75, q0[2]], [q1[0], Y + 0.75, q1[2]], "#b9ad95", { both: true });
    k.quad([q0[0], Y + 0.75, q0[2]], [q1[0], Y + 0.75, q1[2]], [q1[0] * 0.985, Y + 0.75, q1[2] * 0.985], [q0[0] * 0.985, Y + 0.75, q0[2] * 0.985], STONE);
    const mx = (q0[0] + q1[0]) / 2, mz = (q0[2] + q1[2]) / 2, len = Math.hypot(q1[0] - q0[0], q1[2] - q0[2]);
    const gap = Math.abs(Math.atan2(Math.sin((a0 + a1) / 2 - bridge), Math.cos((a0 + a1) / 2 - bridge))) < 0.12;
    if (!gap) k.solid(mx, mz, len + 0.3, 0.8, Y, Y + 0.75, Math.atan2(-(q1[2] - q0[2]), q1[0] - q0[0]));
  }
  // (the ground itself, to stand on: rings of slabs)
  // (as many round each ring as leave no gap between them: at most 9 m apart round it)
  for (let d = 0; d < 60; d += 8) for (let i = 0, n = d ? Math.ceil(TAU * (d + 4) / 9) : 1; i < n; i++) {
    const a = (i + 0.5) / n * TAU, rr = d + 4;
    if (rr > r(a) + 0.5) continue;
    k.solid(Math.sin(a) * (d + 4), Math.cos(a) * (d + 4), 10.5, 10.5, -1.5, Y, -a);
  }
  // the promenade's pergolas: three arcs of columns and slats over the ring
  k.lod(1);
  for (const [from, to] of [[bridge + 0.5, bridge + 1.6], [bridge + 2.2, bridge + 3.3], [bridge + 4.0, bridge + 5.3]] as const) {
    for (let a = from; a < to; a += 0.09) {
      const ri = r(a) - 5.4, ro = r(a) - 1;
      k.beam(Math.sin(a) * ri, Y, Math.cos(a) * ri, Math.sin(a) * ri, Y + 2.9, Math.cos(a) * ri, 0.2, WHITE);
      k.beam(Math.sin(a) * ro, Y, Math.cos(a) * ro, Math.sin(a) * ro, Y + 2.9, Math.cos(a) * ro, 0.2, WHITE);
      k.beam(Math.sin(a) * (ri - 0.3), Y + 3, Math.cos(a) * (ri - 0.3), Math.sin(a) * (ro + 0.3), Y + 3, Math.cos(a) * (ro + 0.3), 0.16, "#8a5a3c");
    }
    k.place(Math.sin((from + to) / 2) * (r((from + to) / 2) - 3.2), Y, Math.cos((from + to) / 2) * (r((from + to) / 2) - 3.2), 0, () => hang(k, life, "stroll", 0, 0, 0, 4, 6));
  }
  for (let a = bridge + 0.3; a < bridge + TAU - 0.3; a += 0.42) k.place(Math.sin(a) * (r(a) - 6.6), Y, Math.cos(a) * (r(a) - 6.6), a + Math.PI, () => { lamp(k, life, 0, 0, 4.5); });
  for (let a = bridge + 0.5; a < bridge + TAU - 0.5; a += 0.6) bench(k, life, Math.sin(a) * (r(a) - 2.4), Math.cos(a) * (r(a) - 2.4) + 0, a);
  // the amphitheatre, looking out to sea
  const R0 = Math.min(30, r(sea) * 0.55);
  k.place(Math.sin(sea) * R0 * 0.25, Y, Math.cos(sea) * R0 * 0.25, sea + Math.PI, () => {
    // (its own +z points back up the seats, away from the sea)
    k.lod(0);
    disc(k, 0, 0.5, -3, 5, STONE, 10, 0, Math.PI / 2, Math.PI * 1.5);
    k.box(0, 0, -3, 10, 0.5, 0.4, STONE);
    k.solid(0, -5, 10, 5, 0, 0.5);
    for (let t = 0; t < 6; t++) {
      const r0 = 3 + t * 1.6, r1 = r0 + 1.6, y = 0.42 * (t + 1);
      disc(k, 0, y, 0, r1, t % 2 ? "#d9cfb9" : "#e6ddc9", 12, r0, -Math.PI / 2, Math.PI / 2);
      k.quad([-r0, y - 0.42, 0], [-r0, y, 0], [r0, y, 0], [r0, y - 0.42, 0], "#cbbfa6", { both: true });
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI / 2 + Math.PI * (i + 0.5) / 6, rm = (r0 + r1) / 2;
        k.solid(Math.sin(a) * rm, Math.cos(a) * rm, (r0 + r1) * Math.PI / 12, 1.6, -0.4, y, a);
      }
    }
    hang(k, life, "sit", 0, 7, Math.PI, 10, 4);
    k.lod(2);
    k.sign(0, 0.6, -5.4, 4, 0.6, { ar: "المسرح المكشوف", en: "Amphitheatre", style: "plate", bg: "#2f4f3a", fg: "#ffffff" }, { double: true });
  });
  // the watchtower by the bridge: a slim shaft, the viewing deck, the water tank, a red light on top
  const ta = bridge + 0.32, td = r(ta) - 11;
  k.place(Math.sin(ta) * td, Y, Math.cos(ta) * td, 0, () => {
    k.lod(0);
    k.cyl(0, 0, 0, 2.2, 1, STONE, { seg: 10 });
    k.cyl(0, 1, 0, 1.5, 25, "#efe9dc", { top: 1.2, seg: 10 });
    k.cyl(0, 26, 0, 4.2, 0.5, "#d9d2c3", { seg: 12 });
    k.cyl(0, 26.5, 0, 4, 2.4, "#6f9fb8", { seg: 12, gloss: 0.9, night: 0.5 });
    k.cyl(0, 28.9, 0, 4.4, 0.4, "#d9d2c3", { seg: 12 });
    k.ball(0, 31.4, 0, 2.6, "#2f8f6a", { seg: 10, squash: 0.9 });
    k.cyl(0, 33.7, 0, 0.12, 1.3, STEEL, { seg: 4 });
    k.box(0, 35, 0, 0.35, 0.35, 0.35, "#ff3a26", { always: 1 });
    k.solid(0, 0, 3.4, 3.4, 0, 33);
    hang(k, life, "wait", 0, 3.4, 0, 3, 1.5);
  });
  // palms on the lawn, the café terrace, the play area, picnic spots
  for (let i = 0; i < 26; i++) {
    const a = rnd() * TAU, d = 8 + rnd() * (r(a) - 18);
    if (Math.abs(Math.atan2(Math.sin(a - sea), Math.cos(a - sea))) < 0.6 && d < R0 * 0.25 + 20) continue;
    palm(k, Math.sin(a) * d, Math.cos(a) * d, 6 + rnd() * 3, Math.floor(rnd() * 1e6), rnd() < 0.5 ? "fan" : "date");
  }
  k.place(0, Y, 0, 0, () => {
    const ca = sea + Math.PI * 0.62, cd = r(ca) * 0.45;
    k.place(Math.sin(ca) * cd, 0, Math.cos(ca) * cd, ca + Math.PI, () => {
      k.lod(0);
      k.box(0, 0, -4, 7, 3, 4, "#f1ece0");
      k.solid(0, -4, 7, 4, 0, 3);
      k.lod(1);
      k.box(0, 3, -1.8, 9, 0.18, 7.5, "#2f8fb5");
      k.quad([-3.2, 1, -1.95], [3.2, 1, -1.95], [3.2, 2.5, -1.95], [-3.2, 2.5, -1.95], "#ffd9a0", { night: 0.7 });
      k.lod(2);
      k.sign(0, 3.2, -1.6, 4, 0.6, { ar: "كافيه الجزيرة", en: "Island Café", style: "shop", bg: "#2f8fb5", fg: "#ffffff" });
      hang(k, life, "queue", 0, -1.4, Math.PI, 3);
      terrace(k, life, 0, 4, 3, 2, rnd);
    });
    const pa = sea - Math.PI * 0.6, pd = r(pa) * 0.5;
    k.place(Math.sin(pa) * pd, 0, Math.cos(pa) * pd, pa, () => {
      k.lod(1);
      flat(k, 0, 0.02, 0, 12, 10, "#c9a77f");
      const cols = ["#c8102e", "#f2c62a", "#1d6fb8", "#2f8f4e"];
      for (let i = 0; i < 4; i++) {
        const x = -4.5 + i * 3;
        k.beam(x, 0, -2, x, 2.6, -2, 0.12, cols[i]!);
        k.beam(x, 0, 2, x, 2.6, 2, 0.12, cols[i]!);
        k.beam(x, 2.6, -2, x, 2.6, 2, 0.12, cols[(i + 1) % 4]!);
      }
      k.place(2, 0, 3.5, 0, () => { k.box(0, 0, 0, 1.2, 1.6, 1.2, "#f2c62a"); k.quad([-0.5, 1.6, 0.6], [0.5, 1.6, 0.6], [0.5, 0.1, 3.2], [-0.5, 0.1, 3.2], "#1d6fb8", { both: true }); });
      hang(k, life, "stroll", 0, 0, 0, 5, 5);
      hang(k, life, "wait", 6.5, 0, -Math.PI / 2, 3, 1.5);
    });
    for (let i = 0; i < 5; i++) {
      const a = sea + Math.PI + (i - 2) * 0.55, d = r(a) * (0.42 + 0.12 * (i % 2));
      k.place(Math.sin(a) * d, 0, Math.cos(a) * d, rnd() * 6, () => { hang(k, life, "chat", 0, 0, 0, 4, 1.6); hang(k, life, "sit", 2.6, 1, 2, 3, 1); });
    }
  });
}

/** Green Island's bridge: an arched footbridge `len` long along +z, its deck at its ends' height */
export function islandBridge(k: Kit, len: number, life: Life): void {
  const W = 6, steps = 12, rise = 1.6;
  k.lod(0);
  for (let i = 0; i < steps; i++) {
    const t0 = i / steps, t1 = (i + 1) / steps, y0 = 0.35 + Math.sin(t0 * Math.PI) * rise, y1 = 0.35 + Math.sin(t1 * Math.PI) * rise;
    const z0 = -len / 2 + len * t0, z1 = -len / 2 + len * t1;
    k.quad([-W / 2, y0, z0], [-W / 2, y1, z1], [W / 2, y1, z1], [W / 2, y0, z0], "#d9d2c3");
    for (const s of [-1, 1]) k.quad([s * W / 2, y0 - 0.5, z0], [s * W / 2, y1 - 0.5, z1], [s * W / 2, y1 + 1, z1], [s * W / 2, y0 + 1, z0], WHITE, { both: true });
    k.solid(0, (z0 + z1) / 2, W, z1 - z0 + 0.05, -1, (y0 + y1) / 2);
    for (const s of [-1, 1]) k.solid(s * (W / 2 - 0.1), (z0 + z1) / 2, 0.25, z1 - z0, (y0 + y1) / 2, (y0 + y1) / 2 + 1);
  }
  for (const z of [-len / 2 + 2, len / 2 - 2]) for (const s of [-1, 1]) lamp(k, life, s * (W / 2 + 0.6), z, 4.5);
  board(k, 4.5, -len / 2 - 2, 3.2, { ar: "الجزيرة الخضراء", en: "Green Island" });
}

// ---- stadiums ----------------------------------------------------------------------------------------

export interface StadiumSpec {
  /** outside: along x (the pitch's length), along z */
  L: number; W: number;
  /** how deep the stands are, and how high they rise */
  depth: number; height: number;
  /** a roof over the stands (with the floodlights along its edge), or four corner masts */
  roof: boolean;
  /** an athletics track round the pitch */
  track: boolean;
  /** the seats' colours: lower tier, upper */
  seats: [string, string];
  name: SignText;
}

/**
 * A football stadium: the bowl of stands (lower and upper tiers) round the pitch, its outer wall,
 * gates at the ends, a white canopy roof or four floodlight masts, the pitch striped and lined (lit
 * at night), and the floodlights' heads written into `life.floods`.
 */
export function stadium(k: Kit, s: StadiumSpec, life: Life): void {
  const SEG = 44, n = 4;
  const fieldA = s.track ? 70 : 60, fieldB = s.track ? 44 : 39;
  const A0 = Math.min(fieldA, s.L / 2 - s.depth), B0 = Math.min(fieldB, s.W / 2 - s.depth);
  const A1 = s.L / 2, B1 = s.W / 2;
  // a point of the bowl's rounded outline, at angle t, from the inside (0) to the outside (1)
  const P = (t: number, f: number): [number, number] => {
    const c = Math.cos(t), sn = Math.sin(t), e = 2 / n;
    const ux = Math.sign(c) * Math.abs(c) ** e, uz = Math.sign(sn) * Math.abs(sn) ** e;
    return [ux * (A0 + (A1 - A0) * f), uz * (B0 + (B1 - B0) * f)];
  };
  const H = s.height, lowH = H * 0.45, wallY = 1.4;
  k.lod(0);
  for (let i = 0; i < SEG; i++) {
    const t0 = i / SEG * TAU, t1 = (i + 1) / SEG * TAU, tm = (t0 + t1) / 2;
    const gate = Math.abs(Math.cos(tm)) > 0.995;
    const prof: [number, number][] = [[0, wallY], [0.48, lowH], [0.52, lowH + 1.5], [1, H]];
    for (let j = 1; j < prof.length; j++) {
      const [fa, ya] = prof[j - 1]!, [fb, yb] = prof[j]!;
      const a0 = P(t0, fa), a1 = P(t1, fa), b0 = P(t0, fb), b1 = P(t1, fb);
      const col = j === 1 ? s.seats[0] : j === 3 ? s.seats[1] : "#cfcac0";
      k.quad([a0[0], ya, a0[1]], [a1[0], ya, a1[1]], [b1[0], yb, b1[1]], [b0[0], yb, b0[1]], (i % 6 === 0 && j !== 2) ? WHITE : col, { both: true });
    }
    // the low wall round the pitch, the outer wall (with the gates at the ends), the walkway on top
    const i0 = P(t0, 0), i1 = P(t1, 0), o0 = P(t0, 1), o1 = P(t1, 1);
    k.quad([i0[0], 0, i0[1]], [i1[0], 0, i1[1]], [i1[0], wallY, i1[1]], [i0[0], wallY, i0[1]], gate ? "#2b2e32" : "#d9d4c8", { both: true });
    k.quad([o1[0], 0, o1[1]], [o0[0], 0, o0[1]], [o0[0], H + 1.2, o0[1]], [o1[0], H + 1.2, o1[1]], i % 2 ? "#e9e6df" : "#dcd8cf", { both: true });
    if (gate) k.quad([o1[0] * 1.002, 0, o1[1] * 1.002], [o0[0] * 1.002, 0, o0[1] * 1.002], [o0[0] * 1.002, 4.5, o0[1] * 1.002], [o1[0] * 1.002, 4.5, o1[1] * 1.002], "#2b2e32");
    // (solid: the outer wall but at the gates, and the stands in steps you can climb)
    const yaw = Math.atan2(-(o1[1] - o0[1]), o1[0] - o0[0]), len = Math.hypot(o1[0] - o0[0], o1[1] - o0[1]);
    if (!gate) k.solid((o0[0] + o1[0]) / 2, (o0[1] + o1[1]) / 2, len + 0.4, 1.2, 0, H + 1.2, yaw);
    else k.solid((o0[0] + o1[0]) / 2, (o0[1] + o1[1]) / 2, len + 0.4, 1.2, 4.5, H + 1.2, yaw);
    if (!gate) for (let q = 0; q < 4; q++) {
      const fa = q / 4, fb = (q + 1) / 4, m0 = P(tm, fa), m1 = P(tm, fb), y = wallY + (H - wallY) * fb;
      const w = Math.hypot(P(t1, (fa + fb) / 2)[0] - P(t0, (fa + fb) / 2)[0], P(t1, (fa + fb) / 2)[1] - P(t0, (fa + fb) / 2)[1]);
      k.solid((m0[0] + m1[0]) / 2, (m0[1] + m1[1]) / 2, w + 0.3, Math.hypot(m1[0] - m0[0], m1[1] - m0[1]) + 0.2, 0, y, yaw);
    }
  }
  // the roof: a canopy from the outer rim reaching in over the stands, the floodlights under its edge
  if (s.roof) {
    for (let i = 0; i < SEG; i++) {
      const t0 = i / SEG * TAU, t1 = (i + 1) / SEG * TAU;
      const o0 = P(t0, 1.02), o1 = P(t1, 1.02), e0 = P(t0, 0.22), e1 = P(t1, 0.22);
      k.quad([o0[0], H + 6, o0[1]], [o1[0], H + 6, o1[1]], [e1[0], H + 9, e1[1]], [e0[0], H + 9, e0[1]], "#f4f3ef", { both: true });
      k.lod(1);
      k.beam(o0[0], 0, o0[1], o0[0], H + 6, o0[1], 0.8, "#d6d3cc");
      k.beam(o0[0], H + 6.2, o0[1], e0[0], H + 9.2, e0[1], 0.5, "#c9c6bf");
      k.lod(0);
      if (i % 2 === 0) {
        const tm = (t0 + t1) / 2, f = P(tm, 0.25);
        k.box(f[0], H + 8.2, f[1], 2.4, 0.6, 2.4, COOL, { night: 1 });
        life.floods.push(k.toWorld(f[0], H + 8.2, f[1]).toArray() as [number, number, number]);
      }
    }
  } else {
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      const t = Math.atan2(sz * B1, sx * A1), o = P(t, 1.1), mh = H + 22;
      k.place(o[0], 0, o[1], 0, () => {
        k.lod(0);
        k.cyl(0, 0, 0, 0.9, mh, "#b9bec2", { top: 0.55, seg: 8 });
        k.solid(0, 0, 1.8, 1.8, 0, mh);
        // the lamp frame, turned to face the pitch
        k.place(0, mh, 0, Math.atan2(-o[0], -o[1]), () => {
          k.box(0, 0, 0.6, 8, 4.6, 0.5, "#5b6166");
          for (let a = 0; a < 4; a++) for (let b = 0; b < 3; b++) k.box(-3 + a * 2, 0.5 + b * 1.4, 0.88, 1.6, 1.1, 0.12, COOL, { night: 1 });
        });
      });
      life.floods.push(k.toWorld(o[0], mh + 2.3, o[1]).toArray() as [number, number, number]);
    }
  }
  // the pitch: stripes of grass (lit at night), the lines, the goals
  const PL = 105, PW = 68;
  if (s.track) {
    k.lod(0);
    for (let i = 0; i < SEG; i++) {
      const t0 = i / SEG * TAU, t1 = (i + 1) / SEG * TAU, a0 = P(t0, 0), a1 = P(t1, 0);
      k.tri([0, 0.02, 0], [a1[0] * 0.995, 0.02, a1[1] * 0.995], [a0[0] * 0.995, 0.02, a0[1] * 0.995], "#b04a36", { night: 0.12 });
    }
  } else {
    k.lod(0);
    for (let i = 0; i < SEG; i++) {
      const t0 = i / SEG * TAU, t1 = (i + 1) / SEG * TAU, a0 = P(t0, 0), a1 = P(t1, 0);
      k.tri([0, 0.02, 0], [a1[0], 0.02, a1[1]], [a0[0], 0.02, a0[1]], "#4f7d35", { night: 0.2 });
    }
  }
  for (let i = 0; i < 14; i++) flat(k, -PL / 2 + PL * (i + 0.5) / 14, 0.04, 0, PL / 14, PW, i % 2 ? "#5d9a3c" : "#529034", { night: 0.32 });
  k.lod(1);
  const line = (x: number, z: number, w: number, d: number) => flat(k, x, 0.05, z, w, d, "#f4f4ee", { night: 0.4 });
  line(0, PW / 2, PL, 0.14); line(0, -PW / 2, PL, 0.14); line(PL / 2, 0, 0.14, PW); line(-PL / 2, 0, 0.14, PW); line(0, 0, 0.14, PW);
  for (const sx of [-1, 1]) {
    line(sx * (PL / 2 - 16.5), 0, 0.14, 40.3); line(sx * (PL / 2 - 8.25), 20.15, 16.5, 0.14); line(sx * (PL / 2 - 8.25), -20.15, 16.5, 0.14);
    line(sx * (PL / 2 - 5.5), 0, 0.14, 18.3); line(sx * (PL / 2 - 2.75), 9.15, 5.5, 0.14); line(sx * (PL / 2 - 2.75), -9.15, 5.5, 0.14);
    // the goal
    k.box(sx * (PL / 2 + 0.06), 0, 3.66, 0.12, 2.44, 0.12, WHITE);
    k.box(sx * (PL / 2 + 0.06), 0, -3.66, 0.12, 2.44, 0.12, WHITE);
    k.box(sx * (PL / 2 + 0.06), 2.38, 0, 0.12, 0.12, 7.44, WHITE);
    k.quad([sx * (PL / 2 + 2), 0, -3.66], [sx * (PL / 2 + 2), 0, 3.66], [sx * (PL / 2 + 0.1), 2.44, 3.66], [sx * (PL / 2 + 0.1), 2.44, -3.66], "#e9e9e9", { both: true });
    k.solid(sx * (PL / 2 + 1), 3.66, 2, 0.15, 0, 2.44);
    k.solid(sx * (PL / 2 + 1), -3.66, 2, 0.15, 0, 2.44);
  }
  for (let i = 0; i < 20; i++) { const a = i / 20 * TAU, b = (i + 1) / 20 * TAU; k.quad([Math.sin(a) * 9.08, 0.05, Math.cos(a) * 9.08], [Math.sin(b) * 9.08, 0.05, Math.cos(b) * 9.08], [Math.sin(b) * 9.22, 0.05, Math.cos(b) * 9.22], [Math.sin(a) * 9.22, 0.05, Math.cos(a) * 9.22], "#f4f4ee", { night: 0.4, both: true }); }
  // the name over the main gate, and people on the concourse
  k.lod(0);
  k.place(0, 0, B1 + 0.8, 0, () => k.sign(0, H * 0.55, 0, Math.min(40, s.L * 0.3), 3, { ...s.name, style: "plate", bg: "#12355e", fg: "#ffffff" }, { night: 0.6 }));
  for (const z of [B1 + 6, -B1 - 6]) k.place(0, 0, z, z > 0 ? 0 : Math.PI, () => { hang(k, life, "stroll", 0, 0, 0, 6, s.L * 0.3); hang(k, life, "chat", s.L * 0.2, 0, 0, 3, 1.2); });
  k.place(0, 0, 0, 0, () => hang(k, life, "stroll", 0, 0, 0, 4, 20));
}

// ---- the ferry ---------------------------------------------------------------------------------------

/** A ferry pier: a deck on piles `len` long out along +z from the shore, `w` wide, its top at `top` above the frame's y. */
export function ferryPier(k: Kit, len: number, w: number, top: number, life: Life, name: SignText): void {
  k.lod(0);
  k.box(0, top - 0.5, len / 2, w, 0.5, len, "#c9c3b4");
  k.solid(0, len / 2, w, len, -3, top);
  k.lod(1);
  for (let z = 2; z <= len; z += 6) for (const s of [-1, 1]) k.cyl(s * (w / 2 - 0.4), -4, z, 0.35, top + 3.6, "#8f8a7e", { seg: 6 });
  for (const s of [-1, 1]) {
    k.box(s * (w / 2 - 0.1), top, len / 2 + 4, 0.08, 1, len - 8, STEEL);
    k.solid(s * (w / 2 - 0.1), len / 2 + 4, 0.2, len - 8, top, top + 1.05);
  }
  // the berth at the end: fenders and bollards
  k.box(0, top - 1.4, len - 0.2, w + 0.4, 1.2, 0.5, "#2b2e32");
  for (const s of [-1, 1]) k.cyl(s * (w / 2 - 0.6), top, len - 1.2, 0.3, 0.6, "#3b3e42", { seg: 6 });
  for (let z = 6; z < len; z += 14) k.place(-w / 2 + 0.6, top, z, 0, () => lamp(k, life, 0, 0, 5));
  k.place(0, top, len - 3, 0, () => { hang(k, life, "wait", 0, 0, 0, 6, 2.2); hang(k, life, "queue", 0, -3, Math.PI, 6); });
  k.place(w / 2 + 0.2, top, 3, Math.PI / 2, () => board(k, 0, 0, 3.2, name));
}

/** The ferry terminal: a ticket hall with a shaded waiting area in front, facing +z (the pier). */
export function ferryTerminal(k: Kit, life: Life, rnd: Rnd): void {
  k.lod(0);
  k.box(0, 0, -3, 18, 4.2, 8, "#eeeae0");
  k.solid(0, -3, 18, 8, 0, 4.2);
  k.box(0, 4.2, -3, 19, 0.3, 9, "#2f6fa8");
  k.lod(1);
  k.quad([-8, 0.5, 1.03], [8, 0.5, 1.03], [8, 3.5, 1.03], [-8, 3.5, 1.03], GLASS, { gloss: 0.8, night: 0.6 });
  k.box(0, 3.2, 4, 18, 0.18, 6, "#f4f3ef");
  for (const x of [-8.5, 0, 8.5]) k.beam(x, 0, 6.8, x, 3.2, 6.8, 0.18, STEEL);
  k.sign(0, 4.6, 1.6, 12, 1.2, { ar: "محطة العبارات - فيلكا", en: "Ferry Terminal - Failaka", style: "plate", bg: "#2f6fa8", fg: "#ffffff" });
  for (let i = 0; i < 4; i++) bench(k, life, -6 + i * 4, 3.4, 0);
  hang(k, life, "queue", -5, 1.8, Math.PI, 5);
  hang(k, life, "wait", 4, 5, 0, 5, 3);
  void rnd;
}

/**
 * The ferry itself, in its own frame: 34 m long along +z (its bow), 9 m across, the waterline at
 * y = 0. Two decks: the lower with a glazed saloon, the upper open with seats and the bridge.
 * Returns where a passenger stands on the open deck, in its own frame.
 */
export function ferryBoat(k: Kit): V3 {
  const B = 4.5;
  // the hull: stations from stern to bow, the gunwale's half breadth and height, the keel
  const st: [number, number, number][] = [[-17, 4.3, 2.4], [-12, 4.5, 2.4], [-4, 4.5, 2.4], [5, 4.3, 2.5], [11, 3.6, 2.7], [15, 2.2, 3], [17, 0.2, 3.3]];
  const hull = "#f4f3ef", band = "#1f4f8a", red = "#a92e2e";
  k.lod(0);
  for (let i = 1; i < st.length; i++) {
    const [z0, b0, h0] = st[i - 1]!, [z1, b1, h1] = st[i]!;
    for (const s of [-1, 1]) {
      k.quad([s * b0, h0, z0], [s * b1, h1, z1], [s * b1 * 0.9, 0.2, z1], [s * b0 * 0.9, 0.2, z0], hull, { both: true });
      k.quad([s * b0 * 0.9, 0.2, z0], [s * b1 * 0.9, 0.2, z1], [s * b1 * 0.5, -1.4, z1], [s * b0 * 0.5, -1.4, z0], red, { both: true });
      k.quad([s * b0 * 1.002, h0 - 0.5, z0], [s * b1 * 1.002, h1 - 0.5, z1], [s * b1 * 1.002, h1 - 0.1, z1], [s * b0 * 1.002, h0 - 0.1, z0], band, { both: true });
    }
    k.quad([-b0, h0, z0], [b0, h0, z0], [b1, h1, z1], [-b1, h1, z1], "#c9c3b4", { both: true });
  }
  k.quad([-st[0]![1], st[0]![2], -17], [st[0]![1], st[0]![2], -17], [st[0]![1] * 0.5, -1.4, -17], [-st[0]![1] * 0.5, -1.4, -17], hull, { both: true });
  // the saloon on the main deck, the bridge on top
  const D = 2.4;
  k.box(0, D, -3, B * 1.8, 2.6, 22, "#eef0f2");
  k.lod(1);
  for (const s of [-1, 1]) for (let i = 0; i < 8; i++) k.quad([s * B * 0.905, D + 0.8, -13 + i * 2.6], [s * B * 0.905, D + 0.8, -11.4 + i * 2.6], [s * B * 0.905, D + 2, -11.4 + i * 2.6], [s * B * 0.905, D + 2, -13 + i * 2.6], "#28394a", { gloss: 0.9, night: 0.6, both: true });
  k.lod(0);
  k.box(0, D + 2.6, -3, B * 1.85, 0.12, 22.4, "#c9c3b4");
  k.box(0, D + 2.72, 5, 6, 2.2, 4, "#eef0f2");
  k.lod(1);
  k.quad([-2.9, D + 3.7, 7.03], [2.9, D + 3.7, 7.03], [2.9, D + 4.6, 7.03], [-2.9, D + 4.6, 7.03], "#28394a", { gloss: 0.9, night: 0.5 });
  k.box(0, D + 4.92, 5, 6.6, 0.2, 4.6, band);
  k.beam(0, D + 5, 4, 0, D + 8, 4, 0.14, STEEL);
  k.box(0, D + 8, 4, 0.3, 0.3, 0.3, "#ffffff", { always: 1 });
  // the open deck's rail and benches
  for (const s of [-1, 1]) { k.box(s * B * 0.92, D + 2.72, -3, 0.06, 1, 22, STEEL); }
  k.box(0, D + 2.72, -14, B * 1.84, 1, 0.06, STEEL);
  for (let i = 0; i < 4; i++) k.place(0, D + 2.72, -11 + i * 3.2, 0, () => props.bench(k));
  // the name on the bows
  k.lod(1);
  for (const s of [-1, 1]) k.sign(s * 3.9, 2.9, 10.5, 4.6, 0.7, { ar: "فيلكا ١", en: "FAILAKA 1", style: "plate", bg: hull, fg: band }, { yaw: s * Math.PI / 2 });
  return [0, D + 2.72, -12.6];
}

// ---- Failaka -------------------------------------------------------------------------------------------

/**
 * An old Kuwaiti courtyard house of mud brick (as Failaka Heritage Village keeps them): plain thick
 * walls round a courtyard, rooms along them under flat roofs on palm-trunk beams whose ends poke out,
 * a low parapet, a carved wooden door, small windows with wooden shutters. `w` by `d`, the door +z.
 */
export function mudHouse(k: Kit, w: number, d: number, seed: number, life?: Life): void {
  const r = rng(seed), hw = w / 2, hd = d / 2, H = 3.4 + r() * 0.6, T = 0.6, wall = [MUD, MUD2, MUD3][Math.floor(r() * 3)]!;
  const room = Math.min(4.2, d * 0.32);
  k.lod(0);
  // the outer walls (the door's gap in the front one)
  const dw = 1.6, dx = (r() - 0.5) * (w - 4);
  k.box(-hw + T / 2, 0, 0, T, H, d, wall);
  k.box(hw - T / 2, 0, 0, T, H, d, wall);
  k.box(0, 0, -hd + T / 2, w, H, T, wall);
  k.box((-hw + dx - dw / 2) / 2, 0, hd - T / 2, dx - dw / 2 + hw, H, T, wall);
  k.box((hw + dx + dw / 2) / 2, 0, hd - T / 2, hw - dx - dw / 2, H, T, wall);
  k.box(dx, 2.5, hd - T / 2, dw, H - 2.5, T, wall);
  for (const [x, z, ww, dd] of [[-hw + T / 2, 0, T, d], [hw - T / 2, 0, T, d], [0, -hd + T / 2, w, T], [(-hw + dx - dw / 2) / 2, hd - T / 2, dx - dw / 2 + hw, T], [(hw + dx + dw / 2) / 2, hd - T / 2, hw - dx - dw / 2, T]] as const) k.solid(x, z, ww, dd, 0, H);
  // the rooms along the back and one side, under their flat roofs
  k.box(0, 0, -hd + room / 2, w - 0.2, H - 0.1, room, wall);
  k.solid(0, -hd + room / 2, w, room, 0, H);
  const side = r() < 0.5 ? -1 : 1;
  k.box(side * (hw - room / 2), 0, room / 2, room, H - 0.1, d - room - 0.2, wall);
  k.solid(side * (hw - room / 2), room / 2, room, d - room, 0, H);
  k.box(0, H, 0, w + 0.06, 0.12, d + 0.06, "#bc9a70");
  // the courtyard's floor
  flat(k, -side * room / 2 * 0.5, 0.04, room / 2, w - room - T * 2, d - room - T * 2, "#d9c19a");
  k.lod(1);
  // the parapet, the beam ends, the door, the shutters
  for (const [x, z, ww, dd] of [[0, hd - 0.2, w, 0.3], [0, -hd + 0.2, w, 0.3], [-hw + 0.2, 0, 0.3, d], [hw - 0.2, 0, 0.3, d]] as const) k.box(x, H + 0.12, z, ww, 0.5, dd, wall);
  for (let x = -hw + 0.8; x < hw - 0.5; x += 0.9) k.cyl(x, H - 0.35, hd + 0.02, 0.09, 0.4, BEAM, { axis: "z", seg: 5 });
  k.box(dx, 0, hd + 0.02, dw - 0.2, 2.4, 0.12, "#7a5434");
  k.lod(2);
  for (let i = 0; i < 5; i++) k.box(dx, 0.3 + i * 0.45, hd + 0.09, dw - 0.4, 0.06, 0.04, "#5e3f25");
  for (const s of [-1, 1]) { const x = dx + s * Math.min(3, hw - 1.5); if (Math.abs(x) < hw - 0.8) k.box(x, 1.4, hd + 0.04, 0.8, 0.8, 0.08, "#6b8a8a"); }
  if (r() < 0.6) k.place(-side * (hw - 2.5), 0.04, 0, 0, () => props.datePalm(k, 5 + r() * 2, Math.floor(r() * 1e6)));
  if (life) hang(k, life, r() < 0.5 ? "chat" : "browse", dx, hd + 1.8, 0, 3, 1.2);
}

/** A small old mosque of mud brick with a short round minaret, its qibla wall to −z, its door +z. */
export function mudMosque(k: Kit, life: Life): void {
  k.lod(0);
  k.box(0, 0, 0, 12, 4, 10, MUD3);
  k.solid(0, 0, 12, 10, 0, 4);
  k.box(0, 4, 0, 12.2, 0.5, 10.2, MUD);
  k.place(5, 0, 4, 0, () => {
    k.cyl(0, 0, 0, 1.4, 9, MUD2, { top: 1.1, seg: 10 });
    k.cyl(0, 9, 0, 1.6, 0.6, MUD, { seg: 10 });
    k.cyl(0, 9.6, 0, 1, 1.8, MUD3, { seg: 10 });
    k.ball(0, 11.4, 0, 1, MUD2, { to: 0.5, seg: 8 });
    k.solid(0, 0, 2.8, 2.8, 0, 11);
  });
  k.lod(1);
  for (let i = 0; i < 3; i++) k.box(-3.5 + i * 3.5, 0, 5.03, 1.4, 2.6, 0.1, "#7a5434");
  for (let x = -5.5; x <= 5.5; x += 0.9) k.cyl(x, 3.6, 5.02, 0.09, 0.4, BEAM, { axis: "z", seg: 5 });
  hang(k, life, "chat", 2.5, 7, 0, 3, 1.1);
  hang(k, life, "wait", -3, 6.5, 0, 2, 1.5);
}

/** A diwaniya under a palm-frond shade: cushions round a carpet, a coffee pot on the coals. */
export function diwaniyaShade(k: Kit, life: Life): void {
  k.lod(1);
  for (const [x, z] of [[-3, -2.5], [3, -2.5], [-3, 2.5], [3, 2.5]] as const) k.beam(x, 0, z, x, 2.7, z, 0.18, "#7a5a3a");
  k.box(0, 2.7, 0, 7, 0.25, 6, "#a38b5a");
  k.box(0, 0, 0, 5, 0.05, 4, "#9b2a2a");
  k.lod(2);
  for (const [x, z, w, d] of [[0, -1.8, 4.6, 0.6], [-2.3, 0, 0.6, 3.6], [2.3, 0, 0.6, 3.6]] as const) k.box(x, 0.05, z, w, 0.35, d, "#d9c9a8");
  k.cyl(0, 0.05, 0.6, 0.35, 0.18, "#4a4a4a", { seg: 6 });
  k.cyl(0, 0.23, 0.6, 0.14, 0.35, "#c9a24a", { top: 0.05, seg: 6 });
  k.solid(0, 0, 0.6, 0.6, 0, 0.4);
  for (const [x, z, a] of [[0, -1.6, 0], [-2.1, 0, Math.PI / 2], [2.1, 0, -Math.PI / 2]] as const) hang(k, life, "sit", x, z, a, 3, 0.8);
}

/**
 * The Hellenistic temple of Ikaros (Failaka's Greek past): a stepped stone platform with the stumps
 * of its columns, a few still standing to full height with their capitals, drums fallen round it.
 */
export function greekTemple(k: Kit, seed: number, life: Life): void {
  const r = rng(seed), W = 12, D = 18, stone = "#d8cba8";
  k.lod(0);
  for (let i = 0; i < 3; i++) { k.box(0, i * 0.35, 0, W + 3 - i, 0.35, D + 3 - i, i % 2 ? "#cdbf9b" : stone); }
  k.solid(0, 0, W + 3, D + 3, 0, 1.05);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 6; j++) {
    if (i > 0 && i < 3 && j > 0 && j < 5) continue;
    const x = -W / 2 + 1 + i * (W - 2) / 3, z = -D / 2 + 1 + j * (D - 2) / 5, h = r() < 0.22 ? 6.5 : 0.4 + r() * 1.8;
    k.cyl(x, 1.05, z, 0.5, h, stone, { seg: 8 });
    if (h > 6) k.box(x, 1.05 + h, z, 1.3, 0.4, 1.3, stone);
    k.solid(x, z, 1, 1, 1.05, 1.05 + h + (h > 6 ? 0.4 : 0));
  }
  k.lod(1);
  for (let i = 0; i < 7; i++) {
    const a = r() * TAU, d = 9 + r() * 4;
    k.place(Math.sin(a) * d, 0, Math.cos(a) * d, r() * TAU, () => { k.cyl(0, 0.5, 0, 0.5, 1.2 + r(), stone, { axis: "x", seg: 8 }); k.solid(0.6, 0, 1.6, 1, 0, 1); });
  }
  board(k, 0, D / 2 + 4, 3.4, { ar: "معبد إيكاروس", en: "Temple of Ikaros" });
  hang(k, life, "browse", 0, D / 2 + 2.5, Math.PI, 4, 3);
  hang(k, life, "stroll", 0, 0, 0, 3, 8);
}

/** The ruined Hellenistic fort round the temple: low broken walls on a square, a tower stump at each corner. */
export function fortRuins(k: Kit, size: number, seed: number): void {
  const r = rng(seed), h = size / 2, stone = "#c7b48c";
  k.lod(0);
  const segs = 8;
  for (const [ax, az, bx, bz] of [[-h, -h, h, -h], [h, -h, h, h], [h, h, -h, h], [-h, h, -h, -h]] as const) {
    for (let i = 0; i < segs; i++) {
      if (r() < 0.18) continue;
      const t0 = i / segs, t1 = (i + 0.92) / segs, hh = 0.6 + r() * 2.2;
      wall(k, ax + (bx - ax) * t0, az + (bz - az) * t0, ax + (bx - ax) * t1, az + (bz - az) * t1, 0, hh, 1.4, stone);
    }
  }
  for (const [x, z] of [[-h, -h], [h, -h], [h, h], [-h, h]] as const) { const hh = 1.5 + r() * 2.5; k.box(x, 0, z, 4.4, hh, 4.4, "#bca983"); k.solid(x, z, 4.4, 4.4, 0, hh); }
}

/** The Bronze Age (Dilmun) settlement's excavated footings: a grid of low stone walls in the sand. */
export function dilmunFootings(k: Kit, w: number, d: number, seed: number, life: Life): void {
  const r = rng(seed), stone = "#b7a27c";
  k.lod(1);
  flat(k, 0, 0.03, 0, w + 4, d + 4, "#d6bf95");
  for (let x = -w / 2; x <= w / 2 + 0.01; x += w / 4) for (let z = -d / 2; z < d / 2; z += d / 5) if (r() < 0.8) wall(k, x, z, x, z + d / 5 - 0.5, 0, 0.3 + r() * 0.5, 0.7, stone);
  for (let z = -d / 2; z <= d / 2 + 0.01; z += d / 5) for (let x = -w / 2; x < w / 2; x += w / 4) if (r() < 0.75) wall(k, x, z, x + w / 4 - 0.5, z, 0, 0.3 + r() * 0.5, 0.7, stone);
  board(k, 0, d / 2 + 4, 3.4, { ar: "موقع دلمون الأثري", en: "Dilmun Bronze Age Site" });
  hang(k, life, "browse", 0, d / 2 + 2.5, Math.PI, 3, 3);
}

/** A house abandoned since 1990, its walls broken and pocked, roof half fallen in. */
export function brokenHouse(k: Kit, w: number, d: number, seed: number): void {
  const r = rng(seed), H = 3.4, conc = "#cfc8b8";
  k.lod(0);
  wall(k, -w / 2, -d / 2, w / 2, -d / 2, 0, H, 0.3, conc);
  wall(k, -w / 2, -d / 2, -w / 2, d / 2, 0, H * (0.6 + r() * 0.4), 0.3, conc);
  wall(k, w / 2, -d / 2, w / 2, d / 2 * 0.3, 0, H * (0.4 + r() * 0.5), 0.3, conc);
  wall(k, -w / 2, d / 2, w * 0.1, d / 2, 0, H * 0.8, 0.3, conc);
  k.quad([-w / 2, H, -d / 2], [w / 2, H, -d / 2], [w / 2, H - 1.4, 0], [-w / 2, H - 0.5, 0], "#bdb6a6", { both: true });
  k.lod(2);
  for (let i = 0; i < 18; i++) k.box(-w / 2 + r() * w, 0.4 + r() * (H - 0.8), d / 2 + 0.16, 0.18 + r() * 0.3, 0.18 + r() * 0.3, 0.04, "#6e6a62");
  for (let i = 0; i < 6; i++) k.box((r() - 0.5) * w, 0, (r() - 0.5) * d, 0.6 + r(), 0.3 + r() * 0.4, 0.5 + r(), "#bfb8a8", { yaw: r() * 3 });
}

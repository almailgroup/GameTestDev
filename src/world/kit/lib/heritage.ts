import { Kit, rng, type Shape } from "../Kit";
import type { Hangout } from "../../kuwait/metro/hangouts";
import * as props from "./props";
import * as desert from "./desert";
import * as shops from "./commerce";
import { flatRoof } from "./roofs";
import { strip } from "./bars";
import { dayBoat } from "./boats";

/**
 * Kuwait's heritage and its places to go out: the Red Fort at Jahra, Sadu House and the National
 * Museum on the Gulf Road, the Sharq fish market and its pier, the Tareq Rajab and Al-Qurain
 * Martyrs museums, the Fahaheel waterfront at Al Kout, the canals of Khiran, Ahmadi's company
 * houses and its oil exhibition, Kubbar's lighthouse, the Jahra Pools reserve's boardwalks and
 * flamingos, Boulevard Park and Murouj, the sea clubs' jetties, and the karak stalls everyone stops
 * at. Each piece fills its lot centred on the origin with its front (the street, or the sea where
 * it says so) on +z. References: docs/heritage.md.
 *
 * A piece given a `Sink` marks in it where people gather (café seats, benches, lawns, queues at a
 * hatch) and the lamps it lights at night, in the world's terms.
 */

/** where a piece writes down its gathering spots and its lamps (Metro and Country are both one) */
export interface Sink { hangouts: Hangout[]; lamps: [number, number, number][] }
type P = [number, number, number];
type P2 = [number, number];
type Rnd = () => number;

const TAU = Math.PI * 2, HALF = Math.PI / 2;
const pick = <T>(r: Rnd, list: readonly T[]): T => list[Math.floor(r() * list.length) % list.length]!;

const MUD = "#b47a55", MUD_DARK = "#9c6545", MUD_LIGHT = "#c48d66", GYPSUM = "#e9dfc8", GYPSUM_SHADE = "#d8ccb1",
  CONCRETE = "#b6ae9f", CONCRETE_DARK = "#9d9587", WOOD = "#6e4728", WOOD_LIGHT = "#9b6d43", DARK = "#2a2c30",
  GLASS = "#9fc4d8", GLASS_DARK = "#3f5563", WARM = "#ffd9a0", WHITE = "#f4f2ec", PAVE = "#d3c9b5", TILE = "#e9e7e0",
  LAWN = "#6f9448", LAWN_DARK = "#5f8540", WATER = "#2f97a6", POOL = "#3fb4c8", POND = "#5d958a",
  GALV = "#a9afb3", BRICK = "#9a5a3e", BRICK_DARK = "#83492f", ROOF_TILE = "#7d4030", OLIVE = "#5b5c3b";
const SADU = { red: "#9e2228", black: "#1e1a18", white: "#efe6d4", ochre: "#c88b38", green: "#2f6a48" };
const WET: Shape = { gloss: 0.85 };

// ---- small shared parts ----------------------------------------------------------------------------

type P3 = [number, number, number];

/** a flat patch facing up: centre x, z; width, depth; at height y */
function flat(k: Kit, x: number, z: number, w: number, d: number, col: string, y = 0.02, o?: Shape): void {
  k.quad([x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2], col, o);
}

/** a flat shape facing up (any outline that its middle can see all of), at height y */
function poly(k: Kit, pts: P2[], y: number, col: string, o?: Shape): void {
  let cx = 0, cz = 0;
  for (const [x, z] of pts) { cx += x; cz += z; }
  cx /= pts.length; cz /= pts.length;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!;
    // (wound so it faces up, whichever way round the outline's given)
    const up = (a[1] - cz) * (b[0] - cx) - (a[0] - cx) * (b[1] - cz) > 0;
    if (up) k.tri([cx, y, cz], [a[0], y, a[1]], [b[0], y, b[1]], col, o);
    else k.tri([cx, y, cz], [b[0], y, b[1]], [a[0], y, a[1]], col, o);
  }
}

/** an outline round (x, z): `n` points on a wandering ellipse, rx by rz */
function blobOutline(x: number, z: number, rx: number, rz: number, n: number, r: Rnd, wobble = 0.18): P2[] {
  const out: P2[] = [], ph = r() * TAU, ph2 = r() * TAU;
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU, f = 1 + wobble * Math.sin(2 * a + ph) + wobble * 0.6 * Math.sin(3 * a + ph2);
    out.push([x + Math.cos(a) * rx * f, z + Math.sin(a) * rz * f]);
  }
  return out;
}

/** an upright panel facing +z: from (x0, y0) to (x1, y1) at depth z */
function faceZ(k: Kit, x0: number, y0: number, x1: number, y1: number, z: number, col: string, o?: Shape): void {
  k.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], col, o);
}

/** a wall from (ax, az) to (bx, bz): `h` high, `t` thick, standing on y; solid unless told not */
function wall(k: Kit, ax: number, az: number, bx: number, bz: number, h: number, t: number, col: string, y = 0, solid = true, o?: Shape): void {
  const L = Math.hypot(bx - ax, bz - az);
  if (L < 0.05) return;
  k.place((ax + bx) / 2, y, (az + bz) / 2, Math.atan2(-(bz - az), bx - ax), () => {
    k.box(0, 0, 0, L, h, t, col, o);
    if (solid) k.solid(0, 0, L, t, 0, h);
  });
}

/** a garden lamp: a post and a glowing lantern `h` high, lit at night */
function lamp(k: Kit, out: Sink | null, x: number, z: number, h = 4.2, col = "#3b3f44"): void {
  k.lod(1);
  k.cyl(x, 0, z, 0.07, h, col, { seg: 5, caps: false });
  k.box(x, h, z, 0.36, 0.5, 0.36, "#fff0cf", { night: 1 });
  k.box(x, h + 0.5, z, 0.46, 0.1, 0.46, col);
  if (out) { const p = k.toWorld(x, h + 0.2, z); out.lamps.push([p.x, p.y, p.z]); }
}

/** write down somewhere people gather, at (lx, lz) of the current frame, facing `turn` from its heading */
function hang(k: Kit, out: Sink | null, kind: Hangout["kind"], lx: number, lz: number, turn = 0, room = 1, r = 1.2): void {
  if (!out) return;
  const p = k.toWorld(lx, 0, lz);
  out.hangouts.push({ kind, x: p.x, y: p.y, z: p.z, heading: k.yaw + turn, r, room });
}

/** a stool or a chair drawn at (lx, lz) that someone sits on, facing `turn` (they come up beside it), a glass or a cup in hand */
function seat(k: Kit, out: Sink | null, lx: number, lz: number, turn: number, cup?: Hangout["cup"]): void {
  if (!out) return;
  const p = k.toWorld(lx, 0, lz);
  out.hangouts.push({ kind: "sit", x: p.x, y: p.y, z: p.z, heading: k.yaw + turn, r: 0.8, room: 1, seat: [p.x, p.z], ...(cup ? { cup } : {}) });
}

function palm(k: Kit, x: number, z: number, h: number, seed: number, kind: "date" | "fan" = "date"): void {
  k.place(x, 0, z, 0, () => props.datePalm(k, h, seed, kind));
}
function tree(k: Kit, x: number, z: number, seed: number, kind: "shade" | "garden" | "tamarisk" = "shade"): void {
  k.place(x, 0, z, 0, () => props.shadeTree(k, seed, kind));
}

/** a plastic stool, 0.45 m */
function stool(k: Kit, x: number, z: number, col: string): void {
  // (four legs splayed out from under its seat)
  k.box(x, 0.4, z, 0.31, 0.045, 0.31, col); k.box(x, 0.33, z, 0.27, 0.07, 0.27, col, { sat: true });
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) k.beam(x + a * 0.16, 0, z + b * 0.16, x + a * 0.12, 0.36, z + b * 0.12, 0.045, col);
}

/** a café table with two chairs either side of it along x, facing each other */
function tableForTwo(k: Kit, x: number, z: number, top: string, chair: string): void {
  k.cyl(x, 0, z, 0.04, 0.72, DARK, { seg: 4, caps: false });
  k.cyl(x, 0.72, z, 0.38, 0.04, top, { seg: 8 });
  for (const s of [-1, 1]) {
    k.box(x + s * 0.62, 0, z, 0.42, 0.45, 0.42, chair);
    k.box(x + s * 0.82, 0.45, z, 0.05, 0.42, 0.42, chair);
  }
}

/** a strip of woven Sadu: red ground, rows of white and black triangles, a band of diamonds; on a panel facing +z from x0 to x1 */
export function saduBand(k: Kit, x0: number, x1: number, y: number, h: number, z: number): void {
  faceZ(k, x0, y, x1, y + h, z, SADU.red);
  const u = h * 0.9, n = Math.max(1, Math.floor((x1 - x0) / u)), w = (x1 - x0) / n, e = z + 0.005;
  faceZ(k, x0, y + h * 0.06, x1, y + h * 0.12, e, SADU.white);
  faceZ(k, x0, y + h * 0.88, x1, y + h * 0.94, e, SADU.white);
  for (let i = 0; i < n; i++) {
    const a = x0 + i * w, m = a + w / 2, b = a + w;
    // teeth up from the bottom and down from the top (al-shajarah, the "tree" teeth), a diamond between
    k.tri([a, y + h * 0.12, e], [b, y + h * 0.12, e], [m, y + h * 0.32, e], i % 2 ? SADU.white : SADU.black);
    k.tri([b, y + h * 0.88, e], [a, y + h * 0.88, e], [m, y + h * 0.68, e], i % 2 ? SADU.black : SADU.white);
    const cy = y + h / 2, dw = w * 0.32, dh = h * 0.16;
    k.quad([m, cy - dh, e + 0.003], [m + dw, cy, e + 0.003], [m, cy + dh, e + 0.003], [m - dw, cy, e + 0.003], i % 3 === 1 ? SADU.ochre : SADU.black);
    k.quad([m, cy - dh * 0.4, e + 0.006], [m + dw * 0.4, cy, e + 0.006], [m, cy + dh * 0.4, e + 0.006], [m - dw * 0.4, cy, e + 0.006], SADU.white);
  }
}

/** a free-standing sign board on two posts, facing +z */
function plaque(k: Kit, x: number, z: number, w: number, text: { ar: string; en: string }, bg = "#3d2a1c", fg = "#f2e6c8"): void {
  k.lod(1);
  for (const s of [-1, 1]) k.box(x + s * (w / 2 - 0.1), 0, z - 0.05, 0.14, 1.5, 0.14, DARK);
  k.sign(x, 1.0, z, w, w * 0.32, { ...text, style: "plate", bg, fg }, { night: 0.35, double: true });
}

// ---- Al-Qasr Al-Ahmar: the Red Fort, Jahra --------------------------------------------------------

/**
 * The Red Fort (Al-Qasr Al-Ahmar) at Jahra, lot 70 × 90 m: a near-square of red mud-brick walls
 * 4.6 m high with stepped Najdi crenellations and palm-trunk beam ends, a round watchtower at each
 * corner (al-mazaghil), the gate in the front wall with its studded wooden doors standing open,
 * and inside the rooms round the walls, the courtyards with the well, and the little mosque with
 * its minaret. Date palms stand round it. Built around 1897 (1914, by other accounts); the 1920
 * Battle of Jahra was fought round it. The walls in life are 88 × 63 m.
 */
export function redFort(k: Kit, out: Sink | null = null): void {
  const W = 54, D = 72, H = 4.6, T = 1.1, x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2, GATE = 3.4, r = rng(1914);
  k.lod(0);
  // the ground inside, packed earth
  flat(k, 0, 0, W - T, D - T, "#bf9d74", 0.03);
  // the walls (the front one either side of the gate)
  wall(k, x0, z0, x1, z0, H, T, MUD);
  wall(k, x0, z0, x0, z1, H, T, MUD);
  wall(k, x1, z0, x1, z1, H, T, MUD);
  wall(k, x0, z1, -GATE / 2 - 1.1, z1, H, T, MUD);
  wall(k, GATE / 2 + 1.1, z1, x1, z1, H, T, MUD);
  // the corner towers
  for (const [tx, tz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]] as const) {
    k.cyl(tx, 0, tz, 3.3, 7.6, MUD_LIGHT, { seg: 12, top: 2.9 });
    k.solid(tx, tz, 5.6, 5.6, 0, 7.6);
  }
  // the gatehouse: two piers, a lintel over the doorway
  for (const s of [-1, 1]) { k.box(s * (GATE / 2 + 1.1), 0, z1 + 0.4, 2.2, 6.2, 2.0, MUD_LIGHT); k.solid(s * (GATE / 2 + 1.1), z1 + 0.4, 2.2, 2.0, 0, 6.2); }
  k.box(0, 3.9, z1 + 0.4, GATE + 0.2, 2.3, 2.0, MUD_LIGHT);
  // the rooms round the walls inside, and the wall between the main courtyard and the back ones
  const RD = 4.6, RH = 3.5;
  k.box(x0 + T / 2 + RD / 2, 0, -6, RD, RH, D - T - 22, MUD_DARK);
  k.solid(x0 + T / 2 + RD / 2, -6, RD, D - T - 22, 0, RH);
  k.box(x1 - T / 2 - RD / 2, 0, -6, RD, RH, D - T - 22, MUD_DARK);
  k.solid(x1 - T / 2 - RD / 2, -6, RD, D - T - 22, 0, RH);
  k.box(0, 0, z0 + T / 2 + RD / 2, W - T - 2 * RD, RH, RD, MUD_DARK);
  k.solid(0, z0 + T / 2 + RD / 2, W - T - 2 * RD, RD, 0, RH);
  const cz = -8;
  wall(k, x0 + T / 2 + RD, cz, -2.2, cz, 3.2, 0.8, MUD);
  wall(k, 2.2, cz, x1 - T / 2 - RD, cz, 3.2, 0.8, MUD);
  wall(k, 0, z0 + T / 2 + RD, 0, cz - 0.4, 3.2, 0.7, MUD);
  // the mosque in the main courtyard's front corner, its minaret beside it
  const mx = x0 + T / 2 + 5.5, mz = z1 - T / 2 - 4.2;
  k.box(mx, 0, mz, 11, 3.8, 8, MUD_DARK);
  k.solid(mx, mz, 11, 8, 0, 3.8);
  k.cyl(mx + 6.4, 0, mz - 2.4, 1.3, 9.5, MUD_LIGHT, { seg: 4, top: 0.9 });
  k.solid(mx + 6.4, mz - 2.4, 2.2, 2.2, 0, 9.5);

  k.lod(1);
  // the doors, swung open into the gateway (old teak, studded)
  for (const s of [-1, 1]) k.place(s * GATE / 2, 0, z1 - 0.3, s * -1.25, () => { k.box(-s * 0.85, 0, -0.08, 1.7, 3.7, 0.16, WOOD); });
  k.box(0, 3.75, z1 + 1.42, GATE + 0.3, 0.18, 0.1, WOOD_LIGHT);
  // the towers' rims and gun slits
  for (const [tx, tz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]] as const) {
    k.cyl(tx, 7.6, tz, 3.05, 0.55, MUD, { seg: 12, caps: false });
    k.cyl(tx, 7.55, tz, 2.95, 0.06, MUD_DARK, { seg: 12 });
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * TAU + 0.3, y = 2.6 + (i % 2) * 2.3;
      k.box(tx + Math.cos(a) * 3.12, y, tz + Math.sin(a) * 3.12, 0.22, 0.6, 0.22, DARK, { yaw: -a });
    }
  }
  // the room doors on the courtyards, the well, the mosque's door and its prayer niche's bulge
  for (let z = z0 + 10; z < z1 - 18; z += 5.5) {
    k.box(x0 + T / 2 + RD + 0.02, 0, z, 0.06, 2.1, 1.1, "#3a2618");
    k.box(x1 - T / 2 - RD - 0.02, 0, z, 0.06, 2.1, 1.1, "#3a2618");
  }
  for (let x = x0 + RD + 6; x < x1 - RD - 4; x += 6) k.box(x, 0, z0 + T / 2 + RD + 0.02, 1.1, 2.1, 0.06, "#3a2618");
  k.cyl(4, 0, 14, 1.2, 0.8, MUD_LIGHT, { seg: 10, caps: false });
  k.cyl(4, 0.75, 14, 1.0, 0.05, "#20303a", { seg: 10 });
  for (const s of [-1, 1]) k.box(4 + s * 1.05, 0.8, 14, 0.12, 1.6, 0.12, WOOD);
  k.box(4, 2.4, 14, 2.3, 0.12, 0.12, WOOD);
  k.solid(4, 14, 2.4, 2.4, 0, 0.8);
  k.box(mx + 2, 0, mz - 4.02, 1.2, 2.2, 0.06, "#3a2618");
  k.cyl(mx + 6.4, 9.5, mz - 2.4, 0.95, 1.1, MUD, { seg: 4, top: 0.6 });
  // a plaque out front
  k.place(-10, 0, z1 + 5, 0, () => plaque(k, 0, 0, 3.2, { ar: "قصر الجهراء الأحمر", en: "Red Fort - Al-Qasr Al-Ahmar" }));

  k.lod(2);
  // stepped crenellations along the tops of the walls, and the palm-trunk beam ends under them
  const crest = (ax: number, az: number, bx: number, bz: number) => {
    const L = Math.hypot(bx - ax, bz - az), n = Math.floor(L / 1.25);
    k.place((ax + bx) / 2, H, (az + bz) / 2, Math.atan2(-(bz - az), bx - ax), () => {
      for (let i = 0; i < n; i++) {
        const x = -L / 2 + (i + 0.5) * L / n;
        for (const s of [-1, 1]) {
          const zz = s * (T / 2 + 0.001);
          if (s > 0) k.tri([x - 0.42, 0, zz], [x + 0.42, 0, zz], [x, 0.85, zz], MUD);
          else k.tri([x + 0.42, 0, zz], [x - 0.42, 0, zz], [x, 0.85, zz], MUD);
        }
        if (i % 2 === 0) k.cyl(x, -0.75, T / 2, 0.09, 0.55, "#5b3c25", { seg: 4, axis: "z" });
      }
    });
  };
  crest(x0, z0, x1, z0); crest(x0, z1, x0, z0); crest(x1, z0, x1, z1); crest(-GATE / 2 - 2.2, z1, x0, z1); crest(x1, z1, GATE / 2 + 2.2, z1);
  // studs on the doors
  for (const s of [-1, 1]) k.place(s * GATE / 2, 0, z1 - 0.3, s * -1.25, () => {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 7; j++) k.box(-s * (0.3 + i * 0.37), 0.4 + j * 0.47, 0.01, 0.07, 0.07, 0.05, "#2b2118");
  });
  // the date palms round the fort, and inside its main courtyard
  k.lod(0);
  for (let i = 0; i < 18; i++) {
    const side = i % 4, f = (Math.floor(i / 4) + 0.5 + (r() - 0.5) * 0.3) / 5;
    const [px, pz] = side === 0 ? [x0 - 5.5, z0 + f * D] : side === 1 ? [x1 + 5.5, z0 + f * D] : side === 2 ? [x0 + f * W, z0 - 5.5] : [x0 + f * W * 0.4 + (f > 0.5 ? W * 0.6 : 0), z1 + 6.5];
    if (Math.abs(px) < 6 && pz > z1) continue;
    palm(k, px, pz, 6 + r() * 4, 1914 + i);
  }
  for (let i = 0; i < 3; i++) palm(k, -12 + i * 9, 6 + r() * 6, 6 + r() * 3, 1920 + i);
  hang(k, out, "stroll", 0, 8, 0, 6, 12);
  hang(k, out, "chat", 4, 17, 0, 3, 1.1);
  hang(k, out, "wait", -8, z1 + 5.5, Math.PI, 2, 1.4);
}

// ---- Sadu House, Gulf Road -------------------------------------------------------------------------

/**
 * Sadu House (Bait Al-Sadu), lot about 22 × 20 m: a traditional courtyard house of white gypsum
 * over coral stone on the Gulf Road beside the National Museum, its carved teak door and wooden
 * window grilles on the street, bands of red, black and white Sadu weaving along its face, and
 * inside, round the courtyard and its tree, rugs hung to show and a ground loom with a strip of
 * weaving on it. (The first house was mud-built, lost in the 1936 floods; the Al Sadu Society has
 * kept it as a weaving house since 1980.)
 */
export function saduHouse(k: Kit, w = 22, d = 20, out: Sink | null = null): void {
  const H = 5.2, T = 0.7, x0 = -w / 2, x1 = w / 2, z0 = -d / 2, z1 = d / 2, DOOR = 2.0, RD = 4.2;
  k.lod(0);
  flat(k, 0, 0, w - T, d - T, "#d8cdb6", 0.03);
  wall(k, x0, z0, x1, z0, H, T, GYPSUM);
  wall(k, x0, z0, x0, z1, H, T, GYPSUM);
  wall(k, x1, z0, x1, z1, H, T, GYPSUM);
  wall(k, x0, z1, -DOOR / 2, z1, H, T, GYPSUM);
  wall(k, DOOR / 2, z1, x1, z1, H, T, GYPSUM);
  k.box(0, 3.1, z1, DOOR, H - 3.1, T, GYPSUM);
  // the rooms round the courtyard (the back row, and either side)
  k.box(0, 0, z0 + T / 2 + RD / 2, w - T, 3.9, RD, GYPSUM_SHADE);
  k.solid(0, z0 + T / 2 + RD / 2, w - T, RD, 0, 3.9);
  for (const s of [-1, 1]) {
    k.box(s * (w / 2 - T / 2 - RD / 2), 0, 1.2, RD, 3.9, d - T - RD - 2.4, GYPSUM_SHADE);
    k.solid(s * (w / 2 - T / 2 - RD / 2), 1.2, RD, d - T - RD - 2.4, 0, 3.9);
  }
  k.lod(1);
  // the parapet's rounded merlons, the carved door, the window grilles, the Sadu bands
  for (let x = x0 + 0.6; x < x1 - 0.3; x += 1.2) k.box(x, H, z1, 0.6, 0.45, T, GYPSUM);
  for (const s of [-1, 1]) k.box(s * DOOR / 4, 0, z1 - 0.1, DOOR / 2 - 0.05, 3.05, 0.12, WOOD, { yaw: s * 0.12 });
  k.box(0, 3.05, z1 + T / 2 + 0.03, DOOR + 0.5, 0.25, 0.06, WOOD_LIGHT);
  for (const sx of [-1, 1]) for (const xx of [3.3, 7.1]) {
    const x = sx * xx;
    k.box(x, 1.4, z1 + T / 2 + 0.02, 1.6, 2.0, 0.05, "#3a2618", { night: 0.4 });
    k.box(x, 1.25, z1 + T / 2 + 0.12, 1.9, 0.12, 0.25, WOOD_LIGHT);
    k.box(x, 3.45, z1 + T / 2 + 0.1, 1.9, 0.14, 0.22, WOOD_LIGHT);
  }
  k.sign(0, H - 0.95, z1 + T / 2 + 0.06, 4.4, 0.75, { ar: "بيت السدو", en: "Sadu House", style: "plate", bg: SADU.red, fg: SADU.white }, { night: 0.3 });
  k.place(0, 0, z1 + T / 2 + 0.02, 0, () => {
    saduBand(k, x0 + 0.6, -DOOR / 2 - 0.4, 3.75, 0.55, 0);
    saduBand(k, DOOR / 2 + 0.4, x1 - 0.6, 3.75, 0.55, 0);
  });
  // a tree in the courtyard, lamps at the door
  tree(k, 2.5, 2.5, 31, "garden");
  lamp(k, out, -DOOR / 2 - 0.9, z1 + 0.9, 2.6);
  lamp(k, out, DOOR / 2 + 0.9, z1 + 0.9, 2.6);
  k.lod(2);
  // rugs hung on the courtyard's walls, and the ground loom: its stakes, the warp, the woven strip
  for (const s of [-1, 1]) k.place(s * (w / 2 - T / 2 - RD - 0.02), 0, 0.5, -s * HALF, () => saduBand(k, -1.6, 1.6, 0.9, 1.9, 0));
  k.place(0, 0, z0 + T / 2 + RD + 0.02, 0, () => saduBand(k, -2.2, 2.2, 1.0, 1.6, 0));
  k.place(-2.6, 0, 1.6, 0, () => {
    for (const s of [-1, 1]) for (const e of [-1, 1]) k.box(s * 0.35, 0, e * 3, 0.08, 0.35, 0.08, WOOD);
    flat(k, 0, 0, 0.62, 6, "#e8dcc2", 0.12);
    flat(k, 0, 0.8, 0.6, 2.4, SADU.red, 0.125);
    for (let i = 0; i < 6; i++) k.tri([-0.28, 0.13, -0.3 + i * 0.4], [0.28, 0.13, -0.3 + i * 0.4], [0, 0.13, -0.48 + i * 0.4], i % 2 ? SADU.white : SADU.black);
    k.box(0.9, 0, 0, 0.4, 0.4, 0.4, "#c9b89a");
  });
  hang(k, out, "browse", 0, z1 + 1.6, Math.PI, 2, 1.2);
  hang(k, out, "chat", 1.5, 0.5, 0, 3, 1);
  hang(k, out, "sit", -1.6, 1.6, HALF, 1);
}

// ---- Kuwait National Museum ------------------------------------------------------------------------

/**
 * The Kuwait National Museum (Michel Écochard, 1977–83), lot about 72 × 58 m: four Brutalist
 * concrete halls round a garden courtyard in the way of a traditional courtyard house — the
 * Heritage Hall and the Archaeology Hall either side, the Planetarium and its white dome at the
 * back, the entrance block at the front — joined by raised walkways over the garden, and in the
 * courtyard the Al-Muhallab, the dhow, up on its cradle.
 */
export function nationalMuseum(k: Kit, w = 72, d = 58, out: Sink | null = null): void {
  const hw = Math.min(20, w * 0.27), hd = d - 10, gx = w / 2 - hw / 2, H = 9;
  const hall = (x: number, name: { ar: string; en: string }, face: number) => {
    k.lod(0);
    k.box(x, 0, -2, hw, H, hd, CONCRETE);
    k.solid(x, -2, hw, hd, 0, H);
    // the heavy roof band, overhanging
    k.box(x, H - 1.6, -2, hw + 1.2, 1.6, hd + 1.2, CONCRETE_DARK);
    k.lod(1);
    // deep vertical slots of window on the courtyard side, and fins on the street
    for (let z = -2 - hd / 2 + 3; z < -2 + hd / 2 - 2; z += 4) {
      k.box(x - face * (hw / 2 + 0.01), 1.2, z, 0.05, 5.6, 1.4, GLASS_DARK, { night: 0.35, gloss: 0.6 });
      k.box(x + face * (hw / 2 + 0.3), 0, z + 2, 0.6, H - 1.6, 0.5, CONCRETE_DARK);
    }
    k.sign(x, H - 1.4, -2 + hd / 2 + 0.62, hw - 4, 1.1, { ...name, style: "plate", bg: "#5f5a52", fg: "#f3efe4" }, { night: 0.5 });
  };
  hall(-gx, { ar: "قاعة التراث", en: "Kuwait Heritage Hall" }, -1);
  hall(gx, { ar: "قاعة الآثار", en: "Hall of Archaeology" }, 1);
  // the planetarium at the back, its dome
  const pw = w - 2 * hw - 4, pz = -d / 2 + 7.5;
  k.lod(0);
  k.box(0, 0, pz, pw, 6, 13, CONCRETE);
  k.solid(0, pz, pw, 13, 0, 6);
  k.ball(0, 6, pz, Math.min(6.5, pw / 2 - 1), "#ece9e1", { seg: 14, to: 0.5 });
  k.solid(0, pz, 8, 8, 6, 12);
  // the entrance block at the front, under a deep canopy
  const ez = d / 2 - 5;
  k.box(0, 0, ez, pw * 0.7, 5, 8, CONCRETE);
  k.solid(0, ez, pw * 0.7, 8, 0, 5);
  k.box(0, 5, ez + 1.5, pw * 0.9, 0.9, 11, CONCRETE_DARK);
  k.lod(1);
  k.box(0, 0.2, ez + 4.02, pw * 0.4, 3.4, 0.05, GLASS, { night: 0.5, gloss: 0.7 });
  k.sign(0, 5.08, ez + 7.02, Math.min(22, pw * 0.85), 0.8, { ar: "متحف الكويت الوطني", en: "Kuwait National Museum", style: "plate", bg: "#4a463f", fg: "#f3efe4" }, { night: 0.6 });
  k.sign(0, 4.0, pz + 6.52, 10, 1, { ar: "القبة السماوية", en: "Planetarium", style: "plate", bg: "#5f5a52", fg: "#f3efe4" }, { night: 0.5 });
  // the raised walkways across the garden, on their columns
  for (const z of [-6, 10]) {
    k.box(0, 4.6, z, w - 2 * hw + 0.4, 0.7, 3.2, CONCRETE_DARK);
    k.box(0, 5.3, z - 1.55, w - 2 * hw + 0.4, 1.0, 0.12, CONCRETE);
    k.box(0, 5.3, z + 1.55, w - 2 * hw + 0.4, 1.0, 0.12, CONCRETE);
    for (const x of [-6, 6]) { k.box(x, 0, z, 0.7, 4.6, 0.7, CONCRETE); k.solid(x, z, 0.7, 0.7, 0, 4.6); }
  }
  // the garden: lawns, paths, palms
  k.lod(0);
  flat(k, 0, 2, w - 2 * hw - 1, d - 22, PAVE, 0.03);
  k.lod(1);
  for (const [x, z] of [[-7, -1], [7, -1], [-7, 14], [7, 14]] as const) flat(k, x, z, 8, 9, LAWN, 0.05);
  for (const [x, z] of [[-11, 18], [11, 18], [-11, -12], [11, -12]] as const) palm(k, x, z, 7, 1983 + x + z, "fan");
  // the Al-Muhallab dhow on its cradle in the courtyard
  k.box(0, 0, 4, 9, 1.0, 2.2, CONCRETE_DARK);
  k.solid(0, 4, 12, 3.4, 0, 1.0);
  k.place(0, 2.0, 4, 0, () => props.dhow(k));
  k.place(0, 0, 8.6, 0, () => plaque(k, 0, 0, 2.6, { ar: "سفينة المهلب", en: "The dhow Al-Muhallab" }));
  for (const x of [-8, 8]) for (const z of [-3, 18]) lamp(k, out, x, z, 3.6);
  hang(k, out, "stroll", 0, 4, 0, 6, 8);
  hang(k, out, "browse", 3, 7.2, Math.PI, 3, 1.2);
  hang(k, out, "wait", -4, d / 2 + 1.5, 0, 3, 2);
}

// ---- the fish market, Sharq ------------------------------------------------------------------------

/**
 * A fish market (the Sharq one beside Souq Sharq; Fahaheel's is the same), lot w × d with its
 * front on the sea (+z): an open hall under three white vaults, its floor and stalls tiled white
 * and blue, fish laid out on crushed ice, ice crates stacked, the auctioneer's stand, and from its
 * front a pier `pier` metres out over the water (whose level is `seaY` here) with the fishing boats
 * and a dhow tied up to it, crates going ashore. Busy from dawn into the morning.
 */
export function fishMarket(k: Kit, w = 44, d = 22, pier = 0, seaY = -1.2, seed = 1, out: Sink | null = null): void {
  const r = rng(seed), H = 5.4, bays = 3, bw = w / bays;
  k.lod(0);
  flat(k, 0, 0, w, d, TILE, 0.04);
  for (let i = 0; i < bays; i++) {
    const x = -w / 2 + (i + 0.5) * bw;
    k.roof(x, H, 0, bw, 2.6, d + 1, "#eef0ec", { gable: "#d9dedb" });
  }
  for (let i = 0; i <= bays; i++) for (const z of [-d / 2, 0, d / 2]) {
    const x = -w / 2 + i * bw;
    k.box(x, 0, z, 0.6, H, 0.6, WHITE);
    k.solid(x, z, 0.6, 0.6, 0, H);
  }
  // the back wall, tiled blue to shoulder height
  k.box(0, 0, -d / 2 + 0.2, w, H, 0.3, WHITE);
  k.solid(0, -d / 2 + 0.2, w, 0.3, 0, H);
  k.lod(1);
  faceZ(k, -w / 2, 0.05, w / 2, 1.6, -d / 2 + 0.36, "#2f6fa8");
  k.sign(0, H - 1.5, -d / 2 + 0.37, Math.min(16, w * 0.4), 1.1, { ar: "سوق السمك", en: "Fish Market", style: "shop", bg: "#1d5f99", fg: "#ffffff" }, { night: 0.9 });
  // the stalls: tiled counters in rows, fish on ice along each
  const fish = ["#c9ced2", "#d98a7a", "#b8c2c8", "#e0b26a", "#9aa7b0"];
  for (const z of [-d / 4, d / 4 - 1]) for (let i = 0; i < bays * 2; i++) {
    const x = -w / 2 + (i + 0.5) * w / (bays * 2);
    k.box(x, 0, z, w / (bays * 2) - 1.8, 0.9, 1.6, "#f2f4f4");
    k.box(x, 0, z, w / (bays * 2) - 1.7, 0.25, 1.7, "#2f6fa8");
    k.box(x, 0.9, z, w / (bays * 2) - 2, 0.06, 1.4, "#e8f2f6", { gloss: 0.4 });
    k.solid(x, z, w / (bays * 2) - 1.8, 1.6, 0, 0.9);
    hang(k, out, "browse", x, z + 1.5, Math.PI, 2, 1.1);
  }
  // lights under the vaults
  for (let i = 0; i < bays; i++) flat(k, -w / 2 + (i + 0.5) * bw, 0, 1.2, d * 0.7, WARM, H - 0.02, { night: 1 });
  // the auctioneer's stand, at the front
  k.box(w / 2 - 5, 0, d / 2 - 3, 2.4, 1.1, 1.6, WOOD_LIGHT);
  k.solid(w / 2 - 5, d / 2 - 3, 2.4, 1.6, 0, 1.1);
  hang(k, out, "chat", w / 2 - 5, d / 2 - 0.8, 0, 4, 1.6);
  hang(k, out, "stroll", 0, 0, 0, 6, Math.min(w, d) / 2 - 2);
  k.lod(2);
  for (const z of [-d / 4, d / 4 - 1]) for (let i = 0; i < bays * 2; i++) {
    const x = -w / 2 + (i + 0.5) * w / (bays * 2), n = 5;
    for (let j = 0; j < n; j++) k.ball(x - (w / (bays * 2) - 3) / 2 + j * (w / (bays * 2) - 3) / (n - 1), 0.98, z + (r() - 0.5) * 0.6, 0.22, pick(r, fish), { seg: 5, squash: 0.35 });
  }
  // ice crates, white boxes with blue lids, stacked here and there
  const crates = (x: number, z: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const cx = x + (i % 3) * 0.8, cy = Math.floor(i / 3) * 0.42;
      k.box(cx, cy, z, 0.72, 0.36, 0.5, "#f4f6f6");
      k.box(cx, cy + 0.36, z, 0.74, 0.05, 0.52, "#2a74b8");
    }
  };
  crates(-w / 2 + 1.2, d / 2 - 1.4, 7);
  crates(-3, d / 2 - 1.2, 5);
  // the pier, out over the sea, its piles down in the water, the boats tied up
  if (pier > 6) {
    const pw = 5, top = 0.28, pz0 = d / 2, pz1 = d / 2 + pier;
    k.lod(0);
    k.box(0, top - 0.35, (pz0 + pz1) / 2, pw, 0.35, pier, "#c7beae");
    k.solid(0, (pz0 + pz1) / 2, pw, pier, seaY - 1, top);
    k.lod(1);
    for (let z = pz0 + 3; z < pz1; z += 5) for (const s of [-1, 1]) k.cyl(s * (pw / 2 - 0.3), seaY - 2, z, 0.25, top - seaY + 1.6, "#8d8679", { seg: 6, caps: false });
    for (let z = pz0 + 4; z < pz1 - 1; z += 8) for (const s of [-1, 1]) k.cyl(s * (pw / 2 - 0.35), top, z, 0.16, 0.45, "#2b2d30", { seg: 6 });
    lamp(k, out, 0, pz1 - 1.5, 4.5);
    k.lod(1);
    let side = 1;
    for (let z = pz0 + 8; z < pz1 - 4; z += 9) {
      const big = z > pz1 - 14 && pier > 26;
      if (big) k.place(side * (pw / 2 + 4.4), seaY, z, side > 0 ? -HALF : HALF, () => props.dhow(k));
      else k.place(side * (pw / 2 + 1.4), seaY - 0.45, z, HALF + (r() - 0.5) * 0.1, () => props.fishingBoat(k, seed * 7 + Math.round(z)));
      side = -side;
    }
    k.lod(2);
    crates(-1.2, pz0 + 5, 4);
    crates(0.4, pz1 - 6, 3);
    hang(k, out, "wait", 0, pz0 + pier * 0.6, 0, 4, 1.8);
    hang(k, out, "chat", -1, pz0 + 6, 0, 3, 1);
  }
}

// ---- karak stalls -----------------------------------------------------------------------------------

/**
 * A roadside karak stall, about 3.4 × 2.6 m with its stools (6 × 6 m): a small bright kiosk with
 * a lit hatch and a neon "Karak" sign, the tea brewing in a big steel urn, paper cups stacked,
 * and plastic stools and little tables out front where people sit with a cup — crowded at
 * sunset, along the Gulf Road, by the dhow harbour, and on the road out to Mutla Ridge.
 */
export function karakStall(k: Kit, seed = 1, out: Sink | null = null): void {
  const r = rng(seed), body = pick(r, ["#f2c62a", "#f08a28", "#2f9e8f", "#d9372c", "#f4f1e8"]), trim = pick(r, ["#1d1f22", "#ffffff", "#7a1f1f"]);
  k.lod(0);
  k.box(0, 0, -0.6, 3.4, 2.6, 2.6, body);
  k.box(0, 2.6, -0.3, 4.0, 0.16, 3.4, trim);
  k.box(0, -0.15, -0.6, 3.5, 0.33, 2.7, "#8d8a83", { sat: true });
  k.solid(0, -0.6, 3.4, 2.6, 0, 2.8);
  k.lod(1);
  faceZ(k, -1.2, 1.0, 1.2, 2.15, 0.71, "#fff1d0", { night: 0.9 });
  k.box(0, 0.95, 0.85, 2.6, 0.08, 0.4, "#d9d6cc");
  // (the hatch's frame, its shelf of tins behind; the door at the side, the panels' joints, a unit on the roof)
  for (const s of [-1, 1]) k.box(s * 1.24, 1.0, 0.72, 0.09, 1.2, 0.08, trim); k.box(0, 2.13, 0.72, 2.57, 0.09, 0.08, trim);
  k.place(1.7, 0, -0.9, HALF, () => { strip(k, 0, 0.12, 0.02, 0.85, 2.0, "#d8d5cc"); strip(k, 0, 0.12, 0.012, 1, 2.1, trim); });
  for (const z of [-1.5, 0.2]) for (const s of [-1, 1]) k.place(s * 1.7, 0, z, s * HALF, () => strip(k, 0, 0.18, 0.012, 0.05, 2.4, trim));
  k.box(-0.9, 2.76, -1.1, 0.8, 0.55, 0.5, "#d5d6d2");
  k.sign(0, 2.8, 1.0, 2.6, 0.62, { ar: "كرك", en: "Karak Chai", style: "neon", fg: pick(r, ["#ffcf3a", "#ff7ab6", "#7fe3ff"]) }, { night: 1 });
  k.quad([-2, 2.55, 1.9], [2, 2.55, 1.9], [2, 2.62, 1.1], [-2, 2.62, 1.1], trim, { both: true });
  k.lod(2);
  // the urn, cups, a tray of chips and sweets, the stools and tables out front
  k.cyl(-0.7, 1.03, 0.4, 0.22, 0.55, GALV, { seg: 8, gloss: 0.7 });
  k.cyl(-0.7, 1.58, 0.4, 0.06, 0.1, DARK, { seg: 5 });
  for (let i = 0; i < 3; i++) k.cyl(0.2 + i * 0.22, 1.03, 0.75, 0.04, 0.3, "#f6f1e6", { seg: 5 });
  k.box(0.9, 1.03, 0.6, 0.6, 0.18, 0.4, "#c8242b");
  const sc = pick(r, ["#e9e5da", "#2f6f4f", "#c8242b", "#2a5aa8"]);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI + 0.2, x = Math.cos(a) * 2.4, z = 2.6 + Math.sin(a) * 1.2;
    stool(k, x, z, sc);
    // (four of the six taken when it's busy, turned in to the tables and the hatch, a glass of karak in hand)
    if (i !== 1 && i !== 3) seat(k, out, x, z, Math.atan2(-x, 2.2 - z), "tea");
  }
  for (const x of [-0.9, 0.9]) k.place(x, 0, 2.7, 0, () => props.plasticTable(k));
  hang(k, out, "queue", 0, 1.4, Math.PI, 4);
  hang(k, out, "chat", 0.2, 5.3, 0, 4, 1.1);
}

// ---- Tareq Rajab Museum, Jabriya -------------------------------------------------------------------

/**
 * The Tareq Rajab Museum, lot w × d (about 36 × 44 m): a villa in a Jabriya block that holds one
 * of the Gulf's first collections of Islamic art (1980), tucked behind a high garden wall and the
 * trees growing over it, its carved wooden gate on the street, arched windows and a lantern over
 * the door.
 */
export function tareqRajab(k: Kit, w = 36, d = 44, seed = 1980, out: Sink | null = null): void {
  const r = rng(seed), H = 3.2, T = 0.4, GATE = 3.2, wallCol = "#d6c3a0";
  k.lod(0);
  flat(k, 0, 0, w - T, d - T, LAWN_DARK, 0.03);
  wall(k, -w / 2, -d / 2, w / 2, -d / 2, H, T, wallCol);
  wall(k, -w / 2, -d / 2, -w / 2, d / 2, H, T, wallCol);
  wall(k, w / 2, -d / 2, w / 2, d / 2, H, T, wallCol);
  wall(k, -w / 2, d / 2, -GATE / 2, d / 2, H, T, wallCol);
  wall(k, GATE / 2, d / 2, w / 2, d / 2, H, T, wallCol);
  // the villa, two storeys, set back in its garden
  const vw = Math.min(18, w - 12), vd = Math.min(14, d - 20), vz = -d / 2 + vd / 2 + 6;
  k.box(0, 0, vz, vw, 7.4, vd, "#e7dcc6");
  k.box(0, 7.4, vz, vw + 0.4, 0.5, vd + 0.4, "#cdbd9d");
  k.solid(0, vz, vw, vd, 0, 7.9);
  k.lod(1);
  // the gate: carved double door under a little roof; the plaque beside it
  k.box(0, 0, d / 2, GATE, 2.9, 0.18, WOOD);
  k.box(0, 2.9, d / 2, GATE + 1, 0.5, 0.9, wallCol);
  k.solid(0, d / 2, GATE, 0.4, 0, 2.9);
  k.sign(GATE / 2 + 1.8, 1.4, d / 2 + T / 2 + 0.03, 2.6, 0.8, { ar: "متحف طارق رجب", en: "Tareq Rajab Museum", style: "plate", bg: "#2a3a4a", fg: "#e9d9a8" }, { night: 0.5 });
  // arched windows (dark, lit a little at night), the porch and its lantern
  for (const fl of [0, 1]) for (let i = 0; i < 4; i++) {
    const x = -vw / 2 + (i + 0.5) * vw / 4;
    k.box(x, 1.0 + fl * 3.6, vz + vd / 2 + 0.02, 1.3, 1.9, 0.05, GLASS_DARK, { night: 0.35 });
    k.ball(x, 2.9 + fl * 3.6, vz + vd / 2 + 0.02, 0.65, GLASS_DARK, { seg: 8, to: 0.5, squash: 0.6, night: 0.35 });
  }
  k.box(0, 0, vz + vd / 2 + 1.5, 5, 0.25, 3, PAVE);
  for (const s of [-1, 1]) k.box(s * 2.2, 0.25, vz + vd / 2 + 2.6, 0.35, 3.1, 0.35, "#cdbd9d");
  k.box(0, 3.35, vz + vd / 2 + 1.5, 5, 0.3, 3.2, "#cdbd9d");
  lamp(k, out, 0, vz + vd / 2 + 3.4, 2.6, "#4a3a22");
  // the path from the gate
  flat(k, 0, (vz + vd / 2 + d / 2) / 2 + 1.5, 2.4, d / 2 - vz - vd / 2 - 3, PAVE, 0.06);
  // the garden: trees close against the wall all round, palms by the house
  k.lod(0);
  for (let i = 0; i < 16; i++) {
    const side = i % 4, f = (Math.floor(i / 4) + 0.5) / 4 + (r() - 0.5) * 0.08;
    const [x, z] = side === 0 ? [-w / 2 + 2.8, -d / 2 + f * d] : side === 1 ? [w / 2 - 2.8, -d / 2 + f * d] : side === 2 ? [-w / 2 + f * w, -d / 2 + 2.6] : [-w / 2 + f * w, d / 2 - 3];
    if (side === 3 && Math.abs(x) < GATE) continue;
    tree(k, x, z, seed + i * 7, i % 3 ? "garden" : "shade");
  }
  for (const s of [-1, 1]) palm(k, s * (vw / 2 + 2.5), vz + vd / 2 + 4, 7 + r() * 2, seed + s);
  hang(k, out, "wait", -GATE / 2 - 1.4, d / 2 + 1.4, 0, 2, 1.2);
  hang(k, out, "stroll", 0, vz + vd / 2 + 6, 0, 3, 4);
}

// ---- Al-Qurain Martyrs Museum ----------------------------------------------------------------------

/** a tank (a T-55 sort of shape), 9 m with its gun, facing +x */
function tank(k: Kit): void {
  k.lod(0);
  k.box(0, 0.45, 0, 6.2, 1.2, 3.3, OLIVE);
  k.solid(0, 0, 6.4, 3.4, 0, 1.65);
  k.ball(0.4, 1.65, 0, 1.25, "#55553a", { seg: 8, to: 0.5, squash: 0.6 });
  k.lod(1);
  for (const s of [-1, 1]) {
    k.box(0, 0, s * 1.35, 6.4, 0.95, 0.65, "#2f3028");
    for (let i = 0; i < 5; i++) k.cyl(-2.3 + i * 1.15, 0.45, s * 1.68, 0.4, 0.05, "#45463a", { seg: 8, axis: "z" });
  }
  k.cyl(1.6, 2.0, 0, 0.12, 4.4, "#4d4d34", { seg: 6, axis: "x" });
  k.cyl(0.0, 2.35, 0.4, 0.35, 0.3, "#4d4d34", { seg: 6 });
}

/**
 * The Al-Qurain Martyrs Museum, lot w × d (about 34 × 30 m): the villa in Qurain where, on 24
 * February 1991, men of the Al-Messilah resistance group held out against the Iraqi army for ten
 * hours. It is kept as it was left: a 1980s two-storey villa in beige render, pocked all over with
 * bullet holes, a corner of it blown in and the rubble left lying, scorched round the windows; a
 * plaque and the flag at its gate, and across the forecourt the Iraqi tank that was left behind.
 */
export function qurainMuseum(k: Kit, w = 34, d = 30, seed = 1991, out: Sink | null = null): void {
  const r = rng(seed), vw = 15, vd = 11, vz = -d / 2 + vd / 2 + 3, H1 = 3.6, H2 = 7.2, render = "#d8c6a1";
  k.lod(0);
  flat(k, 0, 0, w, d, "#cbbd9e", 0.03);
  // the villa, its right-hand corner blown in (the upper storey stops short there)
  k.box(0, 0, vz, vw, H1, vd, render);
  k.box(-1.6, H1, vz, vw - 3.2, H2 - H1, vd, render);
  k.box(vw / 2 - 1.6, H1, vz - 2, 3.2, (H2 - H1) * 0.45, vd - 4, render);
  k.solid(0, vz, vw, vd, 0, H1);
  k.solid(-1.6, vz, vw - 3.2, vd, H1, H2);
  k.box(-1.6, H2, vz, vw - 3.0, 0.7, vd + 0.2, "#c9b68f");
  // the garden wall, low at the front, the gate open
  const T = 0.3;
  wall(k, -w / 2, -d / 2, w / 2, -d / 2, 2.4, T, render);
  wall(k, -w / 2, -d / 2, -w / 2, vz + vd / 2 + 2, 2.4, T, render);
  wall(k, w / 2, -d / 2, w / 2, vz + vd / 2 + 2, 2.4, T, render);
  wall(k, -w / 2, vz + vd / 2 + 2, -3, vz + vd / 2 + 2, 1.4, T, render);
  wall(k, 3, vz + vd / 2 + 2, w / 2, vz + vd / 2 + 2, 1.4, T, render);
  k.lod(1);
  // windows, black and empty, scorched round
  for (const fl of [0, 1]) for (let i = 0; i < 4; i++) {
    const x = -vw / 2 + (i + 0.5) * vw / 4;
    if (fl && x > vw / 2 - 3.2) continue;
    k.box(x, 0.9 + fl * H1, vz + vd / 2 + 0.02, 1.5, 1.6, 0.05, "#16181a");
    k.box(x, 2.3 + fl * H1, vz + vd / 2 + 0.03, 1.9, 0.7, 0.04, "#4a4038");
  }
  // the rubble where the corner was
  for (let i = 0; i < 9; i++) k.box(vw / 2 - 1 + (r() - 0.5) * 3, 0, vz + vd / 2 + 1 + r() * 2.5, 0.6 + r() * 0.9, 0.3 + r() * 0.5, 0.5 + r() * 0.8, pick(r, ["#cbb994", "#a89878", "#8d8068"]), { yaw: r() * 3 });
  k.solid(vw / 2 - 1, vz + vd / 2 + 2.2, 3, 2.6, 0, 0.6);
  // the plaque, the flag, the tank
  k.place(-6, 0, d / 2 - 3, 0, () => plaque(k, 0, 0, 3.4, { ar: "متحف شهداء القرين", en: "Al-Qurain Martyrs Museum" }, "#1f2a22", "#f1ead6"));
  k.place(6.5, 0, d / 2 - 3.2, 0, () => props.flagpole(k, 9));
  k.place(-w / 2 + 6, 0, d / 2 - 6.5, 0.35, () => tank(k));
  k.lod(2);
  // bullet holes, everywhere, and the grenade scars
  const holes = (x0: number, x1: number, y0: number, y1: number, z: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const x = x0 + r() * (x1 - x0), y = y0 + r() * (y1 - y0), s = 0.05 + r() * 0.07;
      faceZ(k, x - s, y - s, x + s, y + s, z, "#3b332b");
    }
  };
  holes(-vw / 2 + 0.2, vw / 2 - 0.2, 0.3, H1 - 0.2, vz + vd / 2 + 0.03, 140);
  holes(-vw / 2 + 0.2, vw / 2 - 3.4, H1 + 0.2, H2 - 0.2, vz + vd / 2 + 0.03, 90);
  for (let i = 0; i < 5; i++) faceZ(k, -vw / 2 + r() * vw - 0.6, 0.4 + r() * 5, -vw / 2 + r() * vw + 0.6, 1.5 + r() * 5, vz + vd / 2 + 0.035, "#6d5f4e");
  hang(k, out, "wait", -6, d / 2 - 1.5, Math.PI, 3, 1.6);
  hang(k, out, "browse", 0, vz + vd / 2 + 3, Math.PI, 3, 1.4);
  hang(k, out, "chat", -w / 2 + 6, d / 2 - 3, 0, 3, 1.2);
}

// ---- jetties and boats ------------------------------------------------------------------------------

/** a white pleasure boat, 8 m, bow to +x, afloat: y = 0 is the waterline */
export function speedboat(k: Kit, colour = "#1f5f9a", seed = 1): void {
  const r = rng(seed), L = 7.5 + r() * 2;
  k.place(0, 0, 0, HALF, () => dayBoat(k, L, colour));
}

/**
 * A jetty out over the water along −z from the origin (where the shore is): `len` long, `w` wide,
 * its deck a little over the shore, on piles down into the sea (level `seaY` here), lamps along
 * it, and `boats` moored to it either side. Walkable.
 */
export function jetty(k: Kit, len: number, w = 3, seaY = -1.1, boats = 2, seed = 1, out: Sink | null = null): void {
  const r = rng(seed), top = 0.35;
  k.lod(0);
  k.box(0, top - 0.25, -len / 2, w, 0.25, len, "#a98a62");
  k.solid(0, -len / 2, w, len, seaY - 1, top);
  k.lod(1);
  for (let z = -2; z > -len; z -= 4) for (const s of [-1, 1]) k.cyl(s * (w / 2 - 0.15), seaY - 2, z, 0.14, top - seaY + 2, "#6b5a45", { seg: 5, caps: false });
  for (let z = -len / 3; z > -len; z -= len / 3) lamp(k, out, w / 2 - 0.2, z, 3.2);
  k.lod(2);
  for (const s of [-1, 1]) k.box(s * (w / 2 - 0.05), top, -len / 2, 0.06, 0.9, len, "#e7e2d6");
  let side = 1;
  for (let i = 0; i < boats; i++) {
    const z = -len + 5 + i * Math.min(10, (len - 6) / Math.max(1, boats));
    k.place(side * (w / 2 + 2.2), seaY, z, side > 0 ? -HALF : HALF, () => speedboat(k, pick(r, ["#1f5f9a", "#c8242b", "#2f8f8a", "#1d1f22"]), seed + i));
    side = -side;
  }
  hang(k, out, "wait", 0, -len + 2, Math.PI, 2, 1);
}

// ---- the sea clubs ----------------------------------------------------------------------------------

/**
 * A sea club on the Gulf Road, lot w × d with its street front on +z and the sea behind it (−z): a
 * low white clubhouse with a blue-trimmed deck over the water side, its name over the gate, a
 * pool, palms, shade sails over a strip of beach, a slipway for jet skis.
 */
export function seaClub(k: Kit, w: number, d: number, name: { ar: string; en: string }, seed = 1, out: Sink | null = null): void {
  const r = rng(seed), trim = pick(r, ["#1f5f9a", "#1d7f8f", "#2a4a8a"]), cw = Math.min(30, w * 0.5), cd = Math.min(12, d * 0.35), cz = d / 2 - cd / 2 - 7;
  k.lod(0);
  flat(k, 0, 0, w, d, "#e4d9c2", 0.03);
  const cx = -w / 2 + cw / 2 + 3, ux = cx - cw * 0.2, uw = cw * 0.55, ud = cd - 2;
  k.box(cx, 0, cz, cw, 4.2, cd, WHITE, { grain: "ashlar" });
  k.box(ux, 4.2, cz - 1, uw, 3.4, ud, WHITE, { grain: "ashlar" });
  flatRoof(k, ux, cz - 1, uw, ud, 7.6, { wall: WHITE, cope: trim, deck: "#c9c0ae", high: 0.9, seed, plant: 1.2, hall: true });
  k.solid(-w / 2 + cw / 2 + 3, cz, cw, cd, 0, 4.2);
  k.solid(-w / 2 + cw / 2 + 3 - cw * 0.2, cz - 1, cw * 0.55, cd - 2, 4.2, 7.6);
  // the front wall and gate
  wall(k, -w / 2, d / 2, -3, d / 2, 2.2, 0.3, WHITE);
  wall(k, 3, d / 2, w / 2, d / 2, 2.2, 0.3, WHITE);
  k.lod(1);
  // (the terrace round the upper floor: its blue slab's edge, tiles, a rail)
  k.box(cx, 4.2, cz, cw + 0.6, 0.3, cd + 0.6, trim);
  k.box(cx, 4.5, cz, cw + 0.3, 0.04, cd + 0.3, "#d8cdb8", { sat: true });
  for (const [ax, az, bx, bz] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]] as const) {
    const a: P3 = [cx + ax * (cw / 2 + 0.15), 5.5, cz + az * (cd / 2 + 0.15)], b: P3 = [cx + bx * (cw / 2 + 0.15), 5.5, cz + bz * (cd / 2 + 0.15)];
    k.beam(...a, ...b, 0.06, "#e8ecee"); k.beam(a[0], 5.02, a[2], b[0], 5.02, b[2], 0.03, "#e8ecee");
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.round(L / 2);
    k.lod(2); for (let i = 0; i < n; i++) k.box(a[0] + (b[0] - a[0]) * i / n, 4.5, a[2] + (b[2] - a[2]) * i / n, 0.06, 1, 0.06, "#e8ecee", { sat: true });
    k.lod(1);
  }
  // glass along the water side, windows to the street and at the ends, their frames; the way in under its canopy
  const bays = (x: number, y: number, z: number, yaw: number, L: number, h: number, step: number, fill: number, skip = -1) => k.place(x, y, z, yaw, () => {
    for (let i = 0, n = Math.max(1, Math.round(L / step)); i < n; i++) {
      if (i === skip) continue;
      const X = -L / 2 + L * (i + 0.5) / n, W = L / n * fill;
      k.box(X, 0, 0.01, W, h, 0.06, GLASS, { night: 0.45, gloss: 0.7, sat: true });
      k.lod(2);
      for (const s of [-1, 0, 1]) k.box(X + s * W / 2, -0.03, 0.05, 0.07, h + 0.06, 0.09, "#e8ecee", { sat: true });
      k.box(X, h, 0.05, W + 0.07, 0.07, 0.09, "#e8ecee"); k.box(X, -0.12, 0.09, W + 0.2, 0.1, 0.2, "#d9d3c4");
      k.lod(1);
    }
  });
  bays(cx, 0.35, cz - cd / 2, Math.PI, cw - 1, 3, 3, 0.96);
  bays(cx, 1, cz + cd / 2, 0, cw - 1.4, 1.7, 3.6, 0.55, 5);
  for (const s of [-1, 1]) bays(cx + s * cw / 2, 1, cz, s * HALF, cd - 2, 1.7, 3.4, 0.55);
  bays(ux, 4.75, cz - 1 - ud / 2, Math.PI, uw - 1, 2.3, 2.8, 0.95);
  bays(ux, 5.2, cz - 1 + ud / 2, 0, uw - 1.4, 1.5, 3.4, 0.55);
  bays(ux + uw / 2, 4.55, cz - 1, HALF, ud - 2, 2.3, 3, 0.7);
  k.box(cx, -0.3, cz, cw + 0.16, 0.6, cd + 0.16, "#cfc5b2", { sat: true });
  {
    const n = Math.max(1, Math.round((cw - 1.4) / 3.6)), x = cx - (cw - 1.4) / 2 + (cw - 1.4) * 5.5 / n, z = cz + cd / 2;
    if (n > 5) {
      k.box(x, 0.02, z + 0.02, 2.6, 2.7, 0.08, GLASS, { night: 0.8, gloss: 0.8 });
      for (const s of [-1, 0, 1]) k.box(x + s * 1.3, 0, z + 0.08, 0.1, 2.8, 0.12, "#e8ecee");
      k.box(x, 3.05, z + 1.1, 4.2, 0.18, 2.4, trim);
      for (const s of [-1, 1]) k.cyl(x + s * 1.8, 0, z + 2, 0.07, 3.05, "#e8ecee", { seg: 8, caps: false });
    }
  }
  // (the street wall's coping, its bays)
  for (const [a, b] of [[-w / 2, -3], [3, w / 2]] as const) {
    k.box((a + b) / 2, 2.2, d / 2, b - a, 0.12, 0.46, trim);
    for (let i = 0, n = Math.round((b - a) / 4.5); i <= n; i++) k.box(a + (b - a) * i / n, -0.3, d / 2, 0.46, 2.5, 0.46, WHITE);
  }
  k.sign(0, 2.6, d / 2 + 0.2, 8, 1.1, { ...name, style: "plate", bg: trim, fg: "#ffffff" }, { night: 0.8, double: true });
  for (const s of [-1, 1]) { k.box(s * 3.2, 0, d / 2, 0.6, 3.8, 0.6, WHITE); k.solid(s * 3.2, d / 2, 0.6, 0.6, 0, 3.8); }
  // the pool
  const px = w / 2 - Math.min(14, w * 0.25) / 2 - 3, pw = Math.min(14, w * 0.25), pd = Math.min(8, d * 0.3);
  flat(k, px, cz, pw + 1.6, pd + 1.6, "#f2f0ea", 0.08);
  k.lod(2);
  for (const s of [-1, 1]) { k.box(px, 0.03, cz + s * (pd / 2 + 0.2), pw + 0.8, 0.16, 0.4, "#f7f5ef"); k.box(px + s * (pw / 2 + 0.2), 0.03, cz, 0.4, 0.16, pd, "#f7f5ef"); k.beam(px + pw / 2 - 1.2 + s * 0.3, 0.1, cz + pd / 2 + 0.35, px + pw / 2 - 1.2 + s * 0.3, 1.05, cz + pd / 2 + 0.2, 0.05, "#dfe4e6"); k.beam(px + pw / 2 - 1.2 + s * 0.3, 1.05, cz + pd / 2 + 0.2, px + pw / 2 - 1.2 + s * 0.3, 0.1, cz + pd / 2 - 0.3, 0.05, "#dfe4e6"); }
  k.lod(1);
  flat(k, px, cz, pw, pd, POOL, 0.1, WET);
  k.solid(px, cz, pw, pd, 0, 0.1);
  // palms, shade sails over the beach behind, loungers
  for (let i = 0; i < 4; i++) palm(k, -w / 2 + 4 + i * (w - 8) / 3, d / 2 - 3, 6 + r() * 3, seed + i, "fan");
  for (let i = 0; i < 3; i++) {
    const x = -w / 2 + (i + 0.5) * w / 3, z = -d / 2 + 5;
    k.cyl(x - 2, -0.3, z - 2, 0.06, 3.35, GALV, { seg: 8 });
    k.cyl(x + 2, -0.3, z + 2, 0.06, 2.95, GALV, { seg: 8 });
    k.cyl(x + 2.4, -0.3, z - 1.6, 0.06, 3.15, GALV, { seg: 8 });
    k.tri([x - 2, 3, z - 2], [x + 2, 2.6, z + 2], [x + 2.4, 2.8, z - 1.6], i % 2 ? "#f1eee6" : trim, { both: true });
    for (const s of [-1, 1]) k.prop("lounger", x + s * 0.7, 0.03, z, Math.PI, 0.74, i, () => { k.box(x + s * 0.7, 0.25, z, 0.66, 0.1, 1.9, "#ece9e0"); });
    hang(k, out, "sit", x, z, Math.PI, 1);
  }
  // the slipway for the jet skis, two of them up on it
  k.quad([w / 2 - 9, 0.06, -d / 2 + 2], [w / 2 - 5, 0.06, -d / 2 + 2], [w / 2 - 5, -0.9, -d / 2 - 4], [w / 2 - 9, -0.9, -d / 2 - 4], "#b7b0a2", { both: true });
  for (const x of [w / 2 - 12, w / 2 - 14.5]) k.place(x, 0.05, -d / 2 + 4, HALF, () => props.jetSki(k, pick(r, ["#d9372c", "#f2c62a", "#1f5f9a"])));
  lamp(k, out, -4.5, d / 2 - 1.5, 3.6);
  lamp(k, out, 4.5, d / 2 - 1.5, 3.6);
  hang(k, out, "chat", px - pw / 2 - 2, cz + pd / 2 + 1.5, 0, 3, 1);
  hang(k, out, "stroll", 0, -d / 2 + 5, 0, 4, w / 3);
}

// ---- Fahaheel: Al Kout's waterfront ------------------------------------------------------------------

/**
 * Al Kout Mall and its waterfront at Fahaheel, lot w × d (about 140 × 72 m) with the sea on +z:
 * the mall built like the old fort it's named for (kout: a fort), beige walls with crenellations
 * and round towers, a glass gateway; in front the plaza with the dancing fountains in their pool
 * (lit at night), palms and benches, and the boardwalk along the sea with the shawarma stands and
 * karak stalls facing the water.
 */
export function alKout(k: Kit, w = 140, d = 72, seed = 1, out: Sink | null = null): void {
  const r = rng(seed), mw = Math.min(100, w - 16), md = d * 0.45, mz = -d / 2 + md / 2 + 4.5, H = 11, beige = "#dcc59b", beige2 = "#cdb284";
  k.lod(0);
  flat(k, 0, md / 2 + 1, w, d - md - 2, PAVE, 0.04);
  k.box(0, 0, mz, mw, H, md, beige);
  k.solid(0, mz, mw, md, 0, H);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const tx = sx * mw / 2, tz = mz + sz * md / 2;
    k.cyl(tx, 0, tz, 4, H + 4, beige2, { seg: 12 });
    k.solid(tx, tz, 7, 7, 0, H + 4);
  }
  // the gateway: a tall glass arch in the middle of the front
  k.box(0, 0, mz + md / 2 + 1.5, 18, H + 3, 3, beige2);
  k.solid(0, mz + md / 2 + 1.5, 18, 3, 0, H + 3);
  k.lod(1);
  k.box(0, 0.3, mz + md / 2 + 3.02, 12, 9, 0.05, GLASS, { night: 0.6, gloss: 0.7 });
  k.ball(0, 9.3, mz + md / 2 + 3.02, 6, GLASS, { seg: 10, to: 0.5, squash: 0.35, night: 0.6, gloss: 0.7 });
  k.sign(0, H + 0.8, mz + md / 2 + 3.06, 14, 1.8, { ar: "مجمع الكوت", en: "Al Kout Mall", style: "shop", bg: "#7a2a1e", fg: "#f7e7c4" }, { night: 1 });
  // the shopfronts along the front, lit
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) k.box(s * (14 + i * (mw / 2 - 18) / 5), 0.3, mz + md / 2 + 0.02, (mw / 2 - 18) / 5 - 1.2, 4, 0.05, i % 2 ? "#f0dcb4" : GLASS, { night: 0.55, gloss: 0.6 });
  // crenellations along the roof and round the towers
  for (let x = -mw / 2 + 2; x < mw / 2 - 1; x += 2.4) k.box(x, H, mz + md / 2, 1.2, 0.9, 0.5, beige);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const tx = sx * mw / 2, tz = mz + sz * md / 2;
    for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; k.box(tx + Math.cos(a) * 3.8, H + 4, tz + Math.sin(a) * 3.8, 1, 0.9, 0.5, beige, { yaw: -a }); }
  }
  // the fountain pool and its jets
  const fz = mz + md / 2 + 14, fw = Math.min(40, w * 0.3), fd = 9;
  flat(k, 0, fz, fw + 2, fd + 2, "#e9e4d8", 0.12);
  flat(k, 0, fz, fw, fd, POOL, 0.14, { gloss: 0.85, night: 0.15 });
  k.solid(0, fz, fw + 2, fd + 2, 0, 0.5);
  for (let i = 0; i < 9; i++) {
    const x = -fw / 2 + (i + 0.5) * fw / 9, h = 2 + 3 * Math.abs(Math.sin(i * 1.3 + seed));
    k.cyl(x, 0.14, fz, 0.14, h, "#d6eef5", { seg: 5, top: 0.04, night: 0.6, gloss: 0.5 });
    k.cyl(x, 0.14, fz + 2.6, 0.1, h * 0.6, "#d6eef5", { seg: 5, top: 0.03, night: 0.6, gloss: 0.5 });
    k.cyl(x, 0.14, fz - 2.6, 0.1, h * 0.6, "#d6eef5", { seg: 5, top: 0.03, night: 0.6, gloss: 0.5 });
  }
  // the boardwalk along the sea, its rail
  const bz = d / 2 - 3;
  flat(k, 0, bz, w, 6, "#a98a62", 0.08);
  k.box(0, 0, d / 2 - 0.1, w, 1.05, 0.08, "#e7e2d6");
  k.solid(0, d / 2 - 0.1, w, 0.3, 0, 1.1);
  // palms, benches, lamps
  for (let i = 0; i < 10; i++) {
    const x = -w / 2 + 6 + i * (w - 12) / 9;
    if (Math.abs(x) > fw / 2 + 2) palm(k, x, fz, 7 + r() * 3, seed + i, "fan");
    lamp(k, out, x + 3, bz - 3.6, 4.4);
  }
  for (let i = 0; i < 6; i++) {
    const x = -w / 2 + 10 + i * (w - 20) / 5;
    k.place(x, 0.08, bz - 1.6, Math.PI, () => props.bench(k));
    hang(k, out, "sit", x, bz - 1.4, 0, 1);
  }
  // the stands on the boardwalk, facing the water
  const stands = [-w * 0.35, -w * 0.2, w * 0.22, w * 0.38];
  stands.forEach((x, i) => k.place(x, 0.08, bz - 5, 0, () => {
    if (i % 2) { karakStall(k, seed + i, out); return; }
    shops.shawarmaStand(k, seed + i);
    hang(k, out, "queue", 0, 2.6, Math.PI, 4);
  }));
  hang(k, out, "stroll", 0, bz, 0, 10, w / 2 - 6);
  hang(k, out, "chat", fw / 2 + 4, fz, 0, 4, 1.2);
  hang(k, out, "wait", -fw / 2 - 4, fz, 0, 4, 2);
  hang(k, out, "stroll", 0, fz, 0, 6, fw / 2);
}

// ---- Khiran: the canal chalets ----------------------------------------------------------------------

/** a white chalet on a canal, lot 11 × 16 m, the water's edge 8.5 m in front of it (+z): two storeys, glass, a roof terrace, its own dock */
function canalChalet(k: Kit, seed: number, seaY: number, out: Sink | null): void {
  const r = rng(seed), accent = pick(r, ["#2f8f8a", "#c9a26a", "#1f5f9a", "#9a9a92"]);
  k.lod(0);
  k.box(0, -0.3, -3, 11, 3.9, 9, WHITE, { grain: "ashlar", sat: true });
  k.box(-1, 3.6, -3.6, 8.5, 3.2, 7.4, "#f8f6f0", { grain: "ashlar", sat: true });
  k.box(-1, 6.8, -3.4, 9.6, 0.22, 8.6, "#f1ede4"); k.box(-1, 7.02, -3.4, 9.2, 0.1, 8.2, accent, { sat: true });
  k.solid(0, -3, 11, 9, 0, 3.6);
  k.solid(-1, -3.6, 8.5, 7.4, 3.6, 6.8);
  k.lod(1);
  // (the front: glass to the floor on the water, in its frames; stone cladding by it; the balcony on the lower roof behind glass)
  const pane = (x: number, y: number, z: number, w: number, h: number, n: number, o: Shape) => {
    strip(k, x, y, z + 0.02, w, h, GLASS, o); k.lod(2);
    for (let q = 0; q <= n; q++) strip(k, x - w / 2 + w * q / n, y, z + 0.05, 0.08, h, "#3a4046"); strip(k, x, y + h - 0.04, z + 0.05, w + 0.08, 0.08, "#3a4046"); strip(k, x, y - 0.03, z + 0.05, w + 0.08, 0.08, "#3a4046");
    k.lod(1);
  };
  k.box(4.2, 0, 1.55, 2, 3.6, 0.16, accent === "#9a9a92" ? "#8a7a64" : "#b9a98c", { grain: "stone" });
  pane(-0.8, 0.15, 1.5, 7.4, 2.9, 4, { night: 0.45, gloss: 0.7 });
  pane(-1, 3.85, 0.1, 6.6, 2.55, 3, { night: 0.35, gloss: 0.7 });
  k.box(0, 3.6, -3, 10.9, 0.04, 8.9, "#cbbfa8", { sat: true }); k.box(0, 3.3, 1.7, 11.3, 0.34, 0.5, "#f1ede4");
  strip(k, 0, 3.64, 1.85, 10.8, 0.95, "#c9d8dc", { gloss: 0.8, both: true }); k.box(0, 4.58, 1.85, 10.9, 0.06, 0.08, "#dfe4e6", { sat: true });
  k.quad([5.42, 3.64, 1.85], [5.42, 3.64, -7.4], [5.42, 4.6, -7.4], [5.42, 4.6, 1.85], "#c9d8dc", { gloss: 0.8, both: true });
  // (the road side: the door under its slab, small windows; windows at the ends; the plant and the water tank on the roof)
  k.place(0, 0, -7.5, Math.PI, () => {
    strip(k, 1.6, 0, 0.03, 1.3, 2.4, "#6b4a30"); strip(k, 1.6, 0, 0.02, 1.6, 2.55, "#efe9dc"); k.box(1.6, 2.7, 0.7, 2.6, 0.16, 1.5, accent);
    for (const x of [-3, 4]) pane(x, 1.1, 0, 1.4, 1.3, 2, { night: 0.35, gloss: 0.7 });
    k.box(-1.6, 0, 0.35, 1.2, 0.95, 0.5, "#d6d6d0");
  });
  k.place(-1, 0, -7.3, Math.PI, () => { for (const x of [-2.4, 0.2, 2.6]) pane(x, 4.7, 0, 1.1, 1.3, 2, { night: 0.3, gloss: 0.7 }); });
  for (const e of [-1, 1]) {
    k.place(e * 5.5, 0, -3, e * HALF, () => { for (const x of [-2.4, 1.6]) pane(x, 0.9, 0, 1.5, 1.7, 2, { night: 0.4, gloss: 0.7 }); });
    k.place(-1 + e * 4.25, 0, -3.6, e * HALF, () => pane(e, 4.5, 0, 2, 1.7, 2, { night: 0.35, gloss: 0.7 }));
  }
  k.box(-3.6, 7.12, -5, 1.8, 0.95, 1.1, "#c9ccc8"); k.cyl(1.6, 7.1, -5.4, 0.6, 1.2, "#e9e6dd", { seg: 10 });
  flat(k, 0, 4, 12, 4, "#d9cbb0", 0.06);
  // its dock, a boat or a jet ski
  k.box(3.5, 0.12, 10.5, 2.2, 0.18, 4, "#a98a62");
  for (const x of [2.6, 4.4]) for (const z of [9, 12.2]) k.cyl(x, seaY - 0.6, z, 0.12, 1.5, "#7d6648", { seg: 6 });
  k.solid(3.5, 10.5, 2.2, 4, seaY - 0.5, 0.3);
  if (r() < 0.6) k.place(-1.2, seaY, 11.5, 0, () => speedboat(k, accent, seed));
  else k.place(-1.2, seaY - 0.22, 11.5, 0, () => props.jetSki(k, pick(r, ["#d9372c", "#f2c62a", "#1f5f9a"])));
  k.lod(2);
  for (let i = 0; i < 2; i++) { const x = -3.5 + i * 1.4; k.prop("lounger", x, 0.06, 3.8, Math.PI, 0.74, i, () => { k.box(x, 0.26, 3.6, 0.66, 0.1, 1.8, "#ece9e0"); }); }
  hang(k, out, "sit", -3, 3.8, 0, 2, 1);
}

/**
 * A stretch of Khiran's resort canals (Sabah Al-Ahmad Sea City), lot w × d (about 150 × 120 m):
 * man-made waterways cut into the shore — a main channel across the lot and branches off it —
 * lined with private white chalets each with its own dock, yachts and jet skis tied up, a public
 * jet-ski ramp, and quays with low white rails. The water's drawn here at the ground's level.
 */
export function khiranCanals(k: Kit, w = 150, d = 120, seed = 1, out: Sink | null = null): void {
  const r = rng(seed), MAIN = 22, BR = 16, Y = 0.04, seaY = Y + 0.02, quay = "#ece6d8";
  // the channels: one along x through the middle, branches along z either side
  const branches: number[] = [];
  for (let x = -w / 2 + 34; x < w / 2 - 20; x += 52) branches.push(x);
  k.lod(0);
  flat(k, 0, 0, w, d, "#e2d6bc", 0.03);
  flat(k, 0, 0, w, MAIN, WATER, Y + 0.02, WET);
  for (const x of branches) for (const s of [-1, 1]) flat(k, x, s * (MAIN / 2 + (d / 2 - MAIN / 2 - 6) / 2), BR, d / 2 - MAIN / 2 - 6, WATER, Y + 0.02, WET);
  // quays and rails along the water (solid: there's no walking into it)
  const rail = (ax: number, az: number, bx: number, bz: number) => {
    wall(k, ax, az, bx, bz, 0.35, 0.6, quay, 0, false);
    k.place((ax + bx) / 2, 0, (az + bz) / 2, Math.atan2(-(bz - az), bx - ax), () => k.solid(0, 0, Math.hypot(bx - ax, bz - az), 0.6, 0, 1.1));
    k.lod(2);
    wall(k, ax, az, bx, bz, 0.06, 0.06, "#ffffff", 1.0, false);
    k.lod(0);
  };
  const bh = d / 2 - 6;
  for (const s of [-1, 1]) {
    let a = -w / 2;
    for (const x of branches) { rail(a, s * MAIN / 2, x - BR / 2, s * MAIN / 2); a = x + BR / 2; }
    rail(a, s * MAIN / 2, w / 2, s * MAIN / 2);
    for (const x of branches) {
      for (const e of [-1, 1]) rail(x + e * BR / 2, s * MAIN / 2, x + e * BR / 2, s * bh);
      rail(x - BR / 2, s * bh, x + BR / 2, s * bh);
    }
  }
  // the chalets: along each branch, facing it, and along the main channel between branches
  let n = 0;
  for (const x of branches) for (const s of [-1, 1]) for (const e of [-1, 1]) {
    for (let z = MAIN / 2 + 10; z < bh - 6; z += 16) {
      k.place(x + e * (BR / 2 + 8.5), 0, s * z, e > 0 ? -HALF : HALF, () => canalChalet(k, seed + n * 13, seaY, out));
      n++;
    }
  }
  // the ramp for the jet skis, by the first branch
  const rx = branches[0]! + BR / 2 + 4;
  k.lod(1);
  k.quad([rx - 2.5, Y + 0.1, MAIN / 2 + 6], [rx + 2.5, Y + 0.1, MAIN / 2 + 6], [rx + 2.5, -0.75, MAIN / 2 - 3], [rx - 2.5, -0.75, MAIN / 2 - 3], "#b7b0a2", { both: true });
  for (let i = 0; i < 3; i++) k.place(rx - 1.5 + i * 1.5, 0.05, MAIN / 2 + 9, 0.3, () => props.jetSki(k, pick(r, ["#d9372c", "#f2c62a", "#1f5f9a", "#2f8f4e"])));
  // yachts out in the main channel, tied up to buoys
  for (let i = 0; i < 4; i++) k.place(-w / 2 + 14 + i * (w - 28) / 3, seaY, (i % 2 ? 1 : -1) * 4, r() * 0.4, () => speedboat(k, pick(r, ["#1f5f9a", "#1d1f22", "#2f8f8a"]), seed + 100 + i));
  for (let x = -w / 2 + 8; x < w / 2; x += 30) lamp(k, out, x, MAIN / 2 + 1.2, 4);
  hang(k, out, "stroll", rx, MAIN / 2 + 5, 0, 4, 6);
}

// ---- Ahmadi -----------------------------------------------------------------------------------------

/**
 * A Kuwait Oil Company house in Ahmadi, lot w × d (about 24 × 30 m), front on +z: Ahmadi was laid
 * out in the late 1940s as a company town in the English way, unlike any Kuwaiti suburb — no high
 * wall, a low hedge round a lawn, and a single-storey bungalow in dark red brick with a pitched
 * tile roof and a veranda, a tree in the garden and a car under the carport.
 */
export function companyHouse(k: Kit, w = 24, d = 30, seed = 1): void {
  const r = rng(seed), hw = Math.min(14, w - 6), hd = Math.min(10, d - 14), hz = -d / 2 + hd / 2 + 4, brick = pick(r, [BRICK, BRICK_DARK, "#a0634a"]);
  k.lod(0);
  flat(k, 0, 0, w - 0.6, d - 0.6, LAWN, 0.03);
  k.box(0, 0, hz, hw, 3.3, hd, brick);
  k.roof(0, 3.3, hz, hw + 1.2, 2.2, hd + 1.2, ROOF_TILE, { yaw: HALF, gable: brick });
  k.solid(0, hz, hw, hd, 0, 3.3);
  k.lod(1);
  // the veranda along the front, its white posts, the windows with cream frames
  k.box(0, 0, hz + hd / 2 + 1.4, hw - 2, 0.2, 2.8, "#c9c1b0");
  k.box(0, 2.9, hz + hd / 2 + 1.4, hw - 1.5, 0.15, 3, "#e9e3d4");
  for (let i = 0; i < 4; i++) k.box(-hw / 2 + 1.5 + i * (hw - 3) / 3, 0.2, hz + hd / 2 + 2.6, 0.2, 2.7, 0.2, "#f1ece0");
  for (const x of [-hw / 4 - 1, hw / 4 + 1]) {
    k.box(x, 0.9, hz + hd / 2 + 0.02, 2, 1.5, 0.05, GLASS_DARK, { night: 0.4 });
    k.box(x, 0.8, hz + hd / 2 + 0.04, 2.2, 1.7, 0.03, "#efe6cf");
  }
  k.box(0, 0.2, hz + hd / 2 + 0.03, 1.1, 2.2, 0.05, "#2f4a3a");
  // the path, the carport, the hedge round the front
  flat(k, 0, (hz + hd / 2 + d / 2) / 2 + 1.4, 1.4, d / 2 - hz - hd / 2 - 2.8, PAVE, 0.05);
  k.place(w / 2 - 4, 0, d / 2 - 5, 0, () => props.carport(k, 5.4, 5.5));
  for (const s of [-1, 1]) k.place(s * (w / 4 + 0.6), 0, d / 2 - 0.6, 0, () => props.hedge(k, w / 2 - 2));
  k.lod(0);
  tree(k, -w / 2 + 3.5, d / 2 - 6, seed + 3, r() < 0.5 ? "shade" : "garden");
  if (r() < 0.5) tree(k, -w / 2 + 3, -d / 2 + 3, seed + 5, "garden");
}

/**
 * The Ahmad Al-Jaber Oil & Gas Exhibition at Ahmadi (KOC, opened 2015, named for the Amir in whose
 * reign oil was struck at Burgan in 1938), lot about 84 × 64 m: long sandstone halls either side
 * of a tall glass atrium, a viewing gallery up a tower to look out over the oil installations, and
 * out front a drilling derrick, a nodding donkey, a wellhead and a tank, under the flags.
 */
export function oilExhibition(k: Kit, w = 84, d = 64, out: Sink | null = null): void {
  const stone = "#d8bb8e", stone2 = "#c6a676", bz = -d / 2 + 15, H = 9;
  k.lod(0);
  flat(k, 0, 0, w, d, PAVE, 0.03);
  for (const s of [-1, 1]) { k.box(s * w * 0.27, 0, bz, w * 0.4, H, 24, stone); k.solid(s * w * 0.27, bz, w * 0.4, 24, 0, H); }
  k.box(0, 0, bz, w * 0.14, H + 6, 26, GLASS, { gloss: 0.8, night: 0.4 });
  k.solid(0, bz, w * 0.14, 26, 0, H + 6);
  // the viewing tower and its glass gallery
  const tx = w * 0.4, tz = bz - 4;
  k.box(tx, 0, tz, 6, 24, 6, stone2);
  k.box(tx, 24, tz, 9, 4, 9, GLASS_DARK, { gloss: 0.8, night: 0.5 });
  k.box(tx, 28, tz, 9.6, 0.6, 9.6, stone2);
  k.solid(tx, tz, 6, 6, 0, 28);
  k.lod(1);
  k.sign(0, H + 1.5, bz + 13.05, 22, 1.5, { ar: "معرض أحمد الجابر للنفط والغاز", en: "Ahmad Al-Jaber Oil & Gas Exhibition", style: "plate", bg: "#174a7a", fg: "#ffffff" }, { night: 0.8 });
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) k.box(s * (w * 0.1 + i * w * 0.05), 1, bz + 12.02, 0.5, H - 2, 0.06, stone2);
  // the exhibits out front
  const ez = d / 2 - 14;
  k.place(-w * 0.3, 0, ez, 0, () => {
    // a drilling derrick, a lattice tower
    const h = 26, b = 4;
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) k.beam(x * b, 0, z * b, x * 0.6, h, z * 0.6, 0.25, "#c8302a");
    for (let y = 3; y < h; y += 3.2) {
      const f = 1 - y / h, e = b * f + 0.6 * (1 - f);
      for (const [ax, az, bx2, bz2] of [[-e, -e, e, -e], [e, -e, e, e], [e, e, -e, e], [-e, e, -e, -e]] as const) k.beam(ax, y, az, bx2, y, bz2, 0.15, "#e9e4d8");
    }
    k.box(0, 0, 0, b * 2 + 2, 1.2, b * 2 + 2, "#6c6f72");
    k.solid(0, 0, b * 2 + 2, b * 2 + 2, 0, 1.2);
    k.solid(0, 0, 1.4, 1.4, 1.2, h);
  });
  k.place(-w * 0.08, 0, ez + 3, 0.4, () => desert.pumpjack(k, 3));
  k.place(w * 0.12, 0, ez + 4, 0, () => desert.wellhead(k, 2));
  k.place(w * 0.28, 0, ez, 0, () => { k.cyl(0, 0, 0, 5, 7, "#e9e6de", { seg: 16 }); k.solid(0, 0, 8.4, 8.4, 0, 7); k.sign(0, 4, 5.02, 6, 1.1, { ar: "نفط الكويت", en: "KOC", style: "plate", bg: "#174a7a", fg: "#ffffff" }); });
  for (const x of [-6, 0, 6]) k.place(x, 0, d / 2 - 3, 0, () => props.flagpole(k, 12));
  for (const x of [-w / 2 + 6, w / 2 - 6]) for (const z of [ez - 8, d / 2 - 6]) lamp(k, out, x, z, 4.6);
  hang(k, out, "stroll", 0, ez - 2, 0, 6, w / 3);
  hang(k, out, "wait", 0, bz + 15, 0, 4, 2);
}

// ---- the Jahra Pools reserve ------------------------------------------------------------------------

/** a flamingo standing in the shallows, 1.3 m, facing +x */
function flamingo(k: Kit, seed: number): void {
  const r = rng(seed), pink = pick(r, ["#e98fa0", "#f0a3ae", "#e27d93"]), down = r() < 0.4;
  k.ball(0, 0.85, 0, 0.26, pink, { seg: 5, squash: 0.75 });
  k.beam(0.2, 0.92, 0, 0.32, down ? 0.6 : 1.35, 0, 0.06, pink);
  k.beam(0.32, down ? 0.6 : 1.35, 0, 0.45, down ? 0.25 : 1.32, 0, 0.05, pink);
  k.box(0.5, down ? 0.2 : 1.27, 0, 0.12, 0.06, 0.05, "#2a2420");
  for (const s of [-1, 1]) k.beam(0, 0.7, s * 0.06, 0, 0, s * 0.06, 0.025, "#d0707e");
}

/** a grey heron, 0.9 m, facing +x */
function heron(k: Kit): void {
  k.ball(0, 0.6, 0, 0.2, "#9aa0a4", { seg: 5, squash: 0.7 });
  k.beam(0.15, 0.65, 0, 0.22, 0.95, 0, 0.06, "#c9cdd0");
  k.box(0.32, 0.92, 0, 0.22, 0.04, 0.04, "#d9a83a");
  for (const s of [-1, 1]) k.beam(0, 0.5, s * 0.05, 0, 0, s * 0.05, 0.025, "#4a4440");
}

/** a gull in flight, 0.8 m across */
export function gull(k: Kit): void {
  k.tri([0, 0, -0.06], [0, 0, 0.06], [0.08, 0.12, -0.42], "#f4f4f2", { both: true });
  k.tri([0, 0, 0.06], [0, 0, -0.06], [0.08, 0.12, 0.42], "#f4f4f2", { both: true });
  k.box(0, -0.04, 0, 0.32, 0.07, 0.08, "#e8e8e6");
}

/** a clump of reeds, r across */
function reeds(k: Kit, r: number, seed: number): void {
  const rnd = rng(seed), n = 5;
  for (let i = 0; i < n; i++) {
    const a = rnd() * TAU, d = rnd() * r * 0.6, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 1.2 + rnd() * 1.1, lean = (rnd() - 0.5) * 0.5;
    k.tri([x - 0.18, 0, z], [x + 0.18, 0, z], [x + lean, h, z + lean * 0.5], i % 2 ? "#9b9b55" : "#7f8a44", { both: true });
    k.tri([x, 0, z - 0.18], [x, 0, z + 0.18], [x + lean * 0.5, h * 0.9, z - lean], i % 2 ? "#a99f5f" : "#8a9550", { both: true });
  }
}

/**
 * The Jahra Pools Nature Reserve, lot w × d (about 150 × 110 m): shallow pools on the coastal flats
 * north-west of the bay, fed by Jahra's treated water, ringed with reed beds and mud; raised wooden
 * boardwalks across them on piles (you can walk them), a bird hide at the end, the visitors'
 * centre at the gate; flamingos and herons in the shallows, gulls over the water.
 */
export function jahraReserve(k: Kit, w = 150, d = 110, seed = 1, out: Sink | null = null): void {
  const r = rng(seed), DECK = 1.2;
  k.lod(0);
  flat(k, 0, 0, w, d, "#a79470", 0.025);
  const pools = [blobOutline(-w * 0.2, -d * 0.12, w * 0.22, d * 0.22, 18, r), blobOutline(w * 0.22, -d * 0.18, w * 0.16, d * 0.18, 16, r), blobOutline(w * 0.12, d * 0.2, w * 0.18, d * 0.13, 16, r)];
  for (const p of pools) poly(k, p, 0.05, POND, WET);
  k.lod(1);
  // mud and reeds round the pools
  for (const p of pools) for (let i = 0; i < p.length; i++) {
    const [x, z] = p[i]!;
    if (i % 2 === 0) k.place(x, 0.05, z, r() * TAU, () => reeds(k, 3, seed + i * 7 + Math.round(x)));
  }
  // the boardwalk: a zigzag across the pools on piles, ramps at its ends, a hide at its far end
  const path: P2[] = [[-w * 0.3, d / 2 - 8], [-w * 0.3, d * 0.05], [-w * 0.05, -d * 0.08], [w * 0.15, -d * 0.02], [w * 0.3, -d * 0.25]];
  k.lod(0);
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = path[i - 1]!, [bx, bz] = path[i]!, L = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(-(bz - az), bx - ax);
    k.place((ax + bx) / 2, 0, (az + bz) / 2, yaw, () => {
      const y0 = i === 1 ? 0 : DECK;
      if (i === 1) {
        // (the first stretch is the ramp up)
        k.quad([-L / 2, 0.05, 1.2], [L / 2, DECK, 1.2], [L / 2, DECK, -1.2], [-L / 2, 0.05, -1.2], "#a98a62", { both: true });
        for (let s = 0; s < L; s += 2) k.solid(-L / 2 + s + 1, 0, 2, 2.4, 0, 0.05 + (DECK - 0.05) * (s + 1) / L);
      } else {
        k.box(0, y0 - 0.15, 0, L + 1.4, 0.15, 2.4, "#a98a62");
        k.solid(0, 0, L + 1.4, 2.4, 0, y0);
      }
      k.lod(1);
      for (let s = -L / 2 + 1; s < L / 2; s += 3) for (const e of [-1, 1]) k.box(s, 0, e * 1.1, 0.15, y0 + 0.95, 0.15, "#6b5a45");
      k.lod(2);
      for (const e of [-1, 1]) k.box(0, y0 + 0.9, e * 1.1, L, 0.08, 0.08, "#6b5a45");
      k.lod(0);
    });
  }
  const [hx, hz] = path[path.length - 1]!;
  k.box(hx + 2, DECK, hz - 3, 5, 2.6, 3.5, "#7d6446");
  k.roof(hx + 2, DECK + 2.6, hz - 3, 5.6, 0.8, 4, "#5c4a33");
  k.solid(hx + 2, hz - 3, 5, 3.5, 0, DECK + 2.6);
  k.lod(1);
  k.box(hx + 2, DECK + 1.3, hz - 1.24, 3.6, 0.35, 0.03, DARK);
  // the visitors' centre at the gate
  const vx = -w / 2 + 12, vz = d / 2 - 14;
  k.lod(0);
  k.box(vx, 0, vz, 16, 4, 9, "#c9aa80");
  k.box(vx, 4, vz, 17, 0.4, 10, "#8a6a48");
  k.solid(vx, vz, 16, 9, 0, 4.4);
  k.lod(1);
  k.box(vx, 0.3, vz + 4.52, 8, 2.8, 0.05, GLASS, { night: 0.4, gloss: 0.7 });
  k.sign(vx, 4.5, vz + 5.02, 12, 1.2, { ar: "محمية الجهراء الطبيعية", en: "Jahra Pools Nature Reserve", style: "plate", bg: "#2f5a3a", fg: "#f1ead6" }, { night: 0.5 });
  lamp(k, out, vx + 9, vz + 6, 3.6);
  // the birds: flamingos in flocks in the shallows, herons by the reeds, gulls overhead
  const inPool = (p: P2[], f: number): P2 => {
    let cx = 0, cz = 0;
    for (const [x, z] of p) { cx += x; cz += z; }
    cx /= p.length; cz /= p.length;
    const v = p[Math.floor(r() * p.length)]!;
    return [cx + (v[0] - cx) * f * r(), cz + (v[1] - cz) * f * r()];
  };
  k.lod(1);
  for (let i = 0; i < 34; i++) {
    const [x, z] = inPool(pools[i % 2 ? 0 : 2]!, 0.75);
    k.place(x, 0.05, z, r() * TAU, () => flamingo(k, seed + i));
  }
  for (let i = 0; i < 6; i++) {
    const p = pools[i % 3]!, [x, z] = p[Math.floor(r() * p.length)]!;
    k.place(x * 0.94, 0.05, z * 0.94, r() * TAU, () => heron(k));
  }
  for (let i = 0; i < 8; i++) k.place(-w * 0.3 + r() * w * 0.6, 6 + r() * 10, -d * 0.3 + r() * d * 0.6, r() * TAU, () => gull(k));
  hang(k, out, "stroll", path[2]![0], path[2]![1], 0, 4, 3);
  hang(k, out, "browse", hx + 2, hz - 1, 0, 3, 1.2);
  hang(k, out, "wait", vx, vz + 6.5, 0, 3, 1.6);
}

// ---- Boulevard Park, Salmiya ------------------------------------------------------------------------

/** a little restaurant pavilion facing +z, 10 × 8 m, with its terrace of tables */
function pavilion(k: Kit, seed: number, name: { ar: string; en: string }, out: Sink | null): void {
  const r = rng(seed), body = pick(r, ["#e9e2d2", "#d9c7a6", "#3d4247", "#f1ece0"]), awn = pick(r, ["#2f4f47", "#8a3a2a", "#c9a26a", "#1f4f7a"]);
  k.lod(0);
  k.box(0, 0, -2, 10, 4, 6, body);
  k.solid(0, -2, 10, 6, 0, 4);
  k.lod(1);
  k.box(0, 0.3, 1.02, 7, 2.9, 0.05, "#f0dcb4", { night: 0.6, gloss: 0.6 });
  k.sign(0, 4.1, 1.05, 6, 0.8, { ...name, style: "neon", fg: pick(r, ["#ffd37a", "#9ff0ff", "#ffffff"]) }, { night: 1 });
  k.quad([-5, 3.2, 3.2], [5, 3.2, 3.2], [5, 3.7, 1.0], [-5, 3.7, 1.0], awn, { both: true });
  k.lod(2);
  for (let i = 0; i < 3; i++) {
    const x = -3.4 + i * 3.4, z = 2.4 + (i % 2) * 0.6;
    tableForTwo(k, x, z, "#e9e4d8", awn);
    seat(k, out, x - 0.62, z, HALF, "coffee");
    seat(k, out, x + 0.62, z, -HALF, "coffee");
  }
}

/**
 * Boulevard Park in Salmiya, lot w × d (about 180 × 130 m): a big landscaped park round a lake —
 * the promenade all the way round it, family lawns with trees and a playground, the dining
 * village's little restaurants round their square, and the indoor shopping hall at the back.
 */
export function boulevardPark(k: Kit, w = 180, d = 130, seed = 1, out: Sink | null = null): void {
  const r = rng(seed), lx = -w * 0.12, lz = -d * 0.05, lrx = w * 0.24, lrz = d * 0.24;
  k.lod(0);
  flat(k, 0, 0, w, d, LAWN, 0.03);
  const lake = blobOutline(lx, lz, lrx, lrz, 24, r, 0.1);
  const walk = lake.map(([x, z]) => [lx + (x - lx) * 1.16, lz + (z - lz) * 1.16] as P2);
  poly(k, walk, 0.05, PAVE);
  poly(k, lake, 0.08, WATER, WET);
  // (the water's edge is railed: no walking in)
  for (let i = 0; i < lake.length; i++) {
    const [ax, az] = lake[i]!, [bx, bz] = lake[(i + 1) % lake.length]!;
    wall(k, ax, az, bx, bz, 0.9, 0.2, "#e7e2d6", 0.05, true);
  }
  // the shopping hall at the back right
  const sx = w / 2 - 34, sz = -d / 2 + 22;
  k.box(sx, 0, sz, 56, 13, 34, "#e9e6de");
  k.box(sx, 13, sz, 58, 0.8, 36, "#b8c3c8");
  k.solid(sx, sz, 56, 34, 0, 13);
  k.lod(1);
  k.box(sx, 0.4, sz + 17.02, 40, 10, 0.05, GLASS, { night: 0.55, gloss: 0.75 });
  k.sign(sx, 10.6, sz + 17.1, 22, 2, { ar: "البوليفارد", en: "The Boulevard", style: "shop", bg: "#1d1f22", fg: "#f2d38a" }, { night: 1 });
  // the dining village: pavilions round a square at the front right
  const NAMES = [{ ar: "مطعم", en: "Grill House" }, { ar: "مقهى", en: "Café" }, { ar: "مشويات", en: "Mashawi" }, { ar: "حلويات", en: "Sweets" }, { ar: "بيتزا", en: "Pizza" }, { ar: "سوشي", en: "Sushi" }];
  const qx = w / 2 - 36, qz = d / 2 - 28;
  flat(k, qx, qz, 50, 36, "#d9cdb4", 0.05);
  NAMES.forEach((n, i) => {
    const row = i < 3 ? -1 : 1, x = qx - 16 + (i % 3) * 16, z = qz + row * 12;
    k.place(x, 0.05, z, row < 0 ? 0 : Math.PI, () => pavilion(k, seed + i * 31, n, out));
  });
  for (let i = 0; i < 4; i++) lamp(k, out, qx - 18 + i * 12, qz, 4.2);
  hang(k, out, "stroll", qx, qz, 0, 8, 10);
  // the family gardens on the left: a playground, benches, trees
  const gx = -w / 2 + 22, gz = d / 2 - 22;
  k.lod(1);
  flat(k, gx, gz, 22, 16, "#c8a878", 0.05);
  k.box(gx - 5, 0, gz, 1.2, 2.8, 1.2, "#2f7fb8");
  k.quad([gx - 4.4, 2.6, gz - 0.6], [gx - 4.4, 2.6, gz + 0.6], [gx + 1, 0.3, gz + 0.6], [gx + 1, 0.3, gz - 0.6], "#e6c22a", { both: true });
  for (const s of [-1, 1]) k.beam(gx + 5 + s * 2, 0, gz - 2, gx + 5 + s * 2, 3, gz - 2, 0.12, "#c8302a");
  k.beam(gx + 3, 3, gz - 2, gx + 7, 3, gz - 2, 0.12, "#c8302a");
  k.solid(gx - 2, gz, 8, 2, 0, 2.8);
  hang(k, out, "stroll", gx, gz, 0, 6, 8);
  for (let i = 0; i < 8; i++) {
    const [x, z] = walk[(i * 3) % walk.length]!, nx = lx + (x - lx) * 1.1, nz = lz + (z - lz) * 1.1;
    k.place(nx, 0.05, nz, Math.atan2(lx - nx, lz - nz), () => props.bench(k));
    hang(k, out, "sit", nx, nz, Math.atan2(lx - nx, lz - nz), 2);
  }
  for (let i = 0; i < 8; i += 2) { const [x, z] = walk[i * 3]!; lamp(k, out, lx + (x - lx) * 1.22, lz + (z - lz) * 1.22, 4.4); }
  // trees through the lawns, palms round the lake
  k.lod(0);
  for (let i = 0; i < 26; i++) {
    const x = -w / 2 + 6 + r() * (w - 12), z = -d / 2 + 6 + r() * (d - 12);
    const nearLake = Math.hypot((x - lx) / (lrx * 1.35), (z - lz) / (lrz * 1.35)) < 1, nearHall = Math.abs(x - sx) < 32 && Math.abs(z - sz) < 21, nearSquare = Math.abs(x - qx) < 30 && Math.abs(z - qz) < 22, nearPlay = Math.abs(x - gx) < 14 && Math.abs(z - gz) < 11;
    if (nearLake || nearHall || nearSquare || nearPlay) continue;
    tree(k, x, z, seed + i * 5, i % 3 ? "shade" : "garden");
  }
  for (let i = 0; i < walk.length; i += 3) { const [x, z] = walk[i]!; palm(k, lx + (x - lx) * 1.3, lz + (z - lz) * 1.3, 7 + r() * 3, seed + 200 + i, "fan"); }
  hang(k, out, "stroll", lx, lz + lrz * 1.1, 0, 10, 12);
  hang(k, out, "chat", -w / 2 + 40, -d / 2 + 20, 0, 4, 1.3);
  k.lod(1);
  k.place(0, 0, d / 2 - 1, 0, () => k.sign(0, 3, 0, 10, 1.4, { ar: "حديقة البوليفارد", en: "Boulevard Park", style: "plate", bg: "#2f5a3a", fg: "#ffffff" }, { night: 0.6, double: true }));
  for (const s of [-1, 1]) { k.box(s * 5.4, 0, d / 2 - 1, 0.5, 4.6, 0.5, "#e9e2d2"); k.solid(s * 5.4, d / 2 - 1, 0.5, 0.5, 0, 4.6); }
}

// ---- Murouj, and the Sahara golf course beside it ---------------------------------------------------

/**
 * Murouj, lot w × d (about 120 × 80 m): an open-air dining and lifestyle hub — two rows of
 * restaurants and cafés in timber and glass facing each other across a green lane of lawns and
 * trees under strings of lights, a fountain at its middle, seats out on the terraces.
 */
export function murouj(k: Kit, w = 120, d = 80, seed = 1, out: Sink | null = null): void {
  const r = rng(seed), lane = d * 0.36;
  k.lod(0);
  flat(k, 0, 0, w, d, PAVE, 0.03);
  flat(k, 0, 0, w - 8, lane, LAWN, 0.05);
  const NAMES = [{ ar: "مقهى", en: "Coffee" }, { ar: "مطعم", en: "Bistro" }, { ar: "برجر", en: "Burger" }, { ar: "حلويات", en: "Desserts" }, { ar: "مشويات", en: "Grill" }, { ar: "عصائر", en: "Juice" }, { ar: "مطعم", en: "Kitchen" }, { ar: "مقهى", en: "Tea House" }];
  const n = Math.max(2, Math.floor((w - 10) / 14));
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const x = -w / 2 + 7 + (i + 0.5) * (w - 14) / n, z = s * (lane / 2 + 7.5);
    k.place(x, 0.03, z, s < 0 ? 0 : Math.PI, () => pavilion(k, seed + i * 17 + (s > 0 ? 500 : 0), NAMES[(i + (s > 0 ? 3 : 0)) % NAMES.length]!, out));
  }
  k.lod(1);
  // the fountain, the strings of lights across the lane, trees down it
  k.place(0, 0.05, 0, 0, () => props.roundaboutIsland(k, 5, "fountain", seed));
  for (let x = -w / 2 + 10; x < w / 2 - 6; x += 12) {
    for (const s of [-1, 1]) k.cyl(x, 0, s * lane / 2, 0.06, 4.2, DARK, { seg: 4, caps: false });
    for (let i = 0; i < 8; i++) {
      const t = (i + 0.5) / 8, z = -lane / 2 + t * lane, sag = 4.2 - 0.8 * Math.sin(t * Math.PI);
      k.box(x, sag, z, 0.12, 0.12, 0.12, WARM, { night: 1 });
    }
    if (Math.abs(x) > 8) { k.lod(0); tree(k, x + 6, (r() - 0.5) * lane * 0.4, seed + x, "garden"); k.lod(1); }
  }
  for (let x = -w / 2 + 16; x < w / 2; x += 24) lamp(k, out, x, -lane / 2 + 0.8, 4);
  hang(k, out, "stroll", 0, 0, 0, 10, w / 2 - 10);
  hang(k, out, "chat", 9, 3, 0, 4, 1.2);
  hang(k, out, "sit", -14, 2, 0, 3, 2);
  k.place(0, 0, d / 2 - 1, 0, () => k.sign(0, 3, 0, 8, 1.4, { ar: "مروج", en: "Murouj", style: "plate", bg: "#3d5a2f", fg: "#ffffff" }, { night: 0.7, double: true }));
  for (const s of [-1, 1]) { k.box(s * 4.4, 0, d / 2 - 1, 0.5, 4.6, 0.5, "#8a6242"); k.solid(s * 4.4, d / 2 - 1, 0.5, 0.5, 0, 4.6); }
}

/**
 * A stretch of the Sahara Kuwait Golf Resort beside Murouj, lot w × d: green fairways in the
 * desert, sand bunkers, a green with its flag, palms and the clubhouse.
 */
export function golf(k: Kit, w = 200, d = 120, seed = 1, out: Sink | null = null): void {
  const r = rng(seed);
  k.lod(0);
  poly(k, blobOutline(-w * 0.15, 0, w * 0.32, d * 0.3, 20, r, 0.12), 0.04, "#79a44c");
  poly(k, blobOutline(w * 0.28, -d * 0.1, w * 0.18, d * 0.28, 16, r, 0.12), 0.04, "#79a44c");
  poly(k, blobOutline(w * 0.3, -d * 0.12, 9, 7, 12, r, 0.1), 0.06, "#8fc25a");
  k.lod(1);
  for (let i = 0; i < 4; i++) poly(k, blobOutline(-w * 0.3 + i * w * 0.18, (r() - 0.5) * d * 0.4, 4 + r() * 3, 3 + r() * 2, 10, r, 0.2), 0.07, "#e8dcb8");
  k.cyl(w * 0.3, 0, -d * 0.12, 0.03, 2.4, WHITE, { seg: 4, caps: false });
  k.quad([w * 0.3, 1.9, -d * 0.12], [w * 0.3 + 0.7, 2.1, -d * 0.12], [w * 0.3 + 0.7, 2.4, -d * 0.12], [w * 0.3, 2.4, -d * 0.12], "#d9372c", { both: true });
  // the clubhouse
  const cx = -w / 2 + 22, cz = d / 2 - 14;
  k.lod(0);
  k.box(cx, 0, cz, 30, 6, 14, "#e7dcc6");
  k.roof(cx, 6, cz, 32, 2.4, 16, "#8a6242", { yaw: HALF });
  k.solid(cx, cz, 30, 14, 0, 6);
  k.lod(1);
  k.box(cx, 0.3, cz - 7.02, 22, 4, 0.05, GLASS, { night: 0.45, gloss: 0.7 });
  k.sign(cx, 4.6, cz + 7.05, 14, 1.2, { ar: "منتجع صحارى للجولف", en: "Sahara Kuwait Golf Resort", style: "plate", bg: "#2f4f2a", fg: "#f1ead6" }, { night: 0.5 });
  lamp(k, out, cx + 17, cz + 4, 4);
  k.lod(0);
  for (let i = 0; i < 14; i++) palm(k, -w / 2 + 8 + r() * (w - 16), d / 2 - 4 - r() * 12, 7 + r() * 4, seed + i, i % 2 ? "date" : "fan");
  hang(k, out, "stroll", w * 0.25, -d * 0.1, 0, 4, 12);
}

// ---- Kubbar Island ----------------------------------------------------------------------------------

/**
 * Kubbar's lighthouse: a skeletal steel tower, square and tapering, 25 m on a concrete base, banded
 * black and white, its lantern lit after dark.
 */
export function lighthouse(k: Kit): void {
  const H = 25, b0 = 2.6, b1 = 0.9;
  k.lod(0);
  k.box(0, 0, 0, 7, 1.2, 7, "#c9c3b6");
  k.solid(0, 0, 7, 7, 0, 1.2);
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) k.beam(x * b0, 1.2, z * b0, x * b1, H, z * b1, 0.3, "#e9e9e6");
  k.solid(0, 0, 1.4, 1.4, 1.2, H);
  k.lod(1);
  for (let y = 3; y < H - 1; y += 2.2) {
    const f = (y - 1.2) / (H - 1.2), e = b0 + (b1 - b0) * f, band = Math.floor(y / 4.4) % 2 ? "#1d1f22" : "#f4f4f2";
    for (const [ax, az, bx, bz] of [[-e, -e, e, -e], [e, -e, e, e], [e, e, -e, e], [-e, e, -e, -e]] as const) k.beam(ax, y, az, bx, y, bz, 0.22, band);
  }
  k.box(0, H, 0, 2.6, 0.3, 2.6, "#1d1f22");
  k.cyl(0, H + 0.3, 0, 0.7, 1.6, "#fff4c8", { seg: 8, night: 1, gloss: 0.6 });
  k.cyl(0, H + 1.9, 0, 0.85, 0.7, "#c8302a", { seg: 8, top: 0.1 });
}

/** the island's ground at a point of its own frame, as `height` has it (over a sea level of 0) */
export type IsleShape = (x: number, z: number) => number;

/**
 * Kubbar Island, built round its own middle (its sea level at y = `sea`): the low ring of pale sand
 * itself, drawn finely over the island's shape (`height`, out to `r` and its shore, `shore(a)` on
 * each bearing), scrub on its crown, the lighthouse, a jetty off its west side, pleasure boats at
 * anchor in the turquoise shallows, coral heads under the water, and gulls wheeling overhead.
 */
export function kubbar(k: Kit, height: IsleShape, shore: (a: number) => number, r: number, sea: number, seed = 1, out: Sink | null = null): void {
  const rnd = rng(seed), RINGS = 9, SEG = 32;
  const at = (a: number, f: number): P => { const d = shore(a) * f; const x = Math.sin(a) * d, z = Math.cos(a) * d; return [x, height(x, z) + 0.03, z]; };
  const col = (f: number) => (f < 0.55 ? "#cdb98e" : f < 0.85 ? "#e4d6b0" : "#efe5c8");
  k.lod(0);
  for (let j = 0; j < RINGS; j++) {
    const f0 = j / RINGS, f1 = (j + 1) / RINGS * 1.04;
    for (let i = 0; i < SEG; i++) {
      const a0 = i / SEG * TAU, a1 = (i + 1) / SEG * TAU;
      const p00 = at(a0, f0), p01 = at(a1, f0), p10 = at(a0, f1), p11 = at(a1, f1);
      // (wound to face up: bearing a turns from +z towards +x)
      if (j === 0) k.tri(p00, p10, p11, col(f1));
      else k.quad(p00, p10, p11, p01, col(f1));
    }
  }
  // the lighthouse, a little off the middle; scrub on the crown
  k.place(r * 0.12, height(r * 0.12, -r * 0.08), -r * 0.08, 0.3, () => lighthouse(k));
  k.lod(1);
  for (let i = 0; i < 26; i++) {
    const a = rnd() * TAU, f = 0.15 + rnd() * 0.55, x = Math.sin(a) * shore(a) * f, z = Math.cos(a) * shore(a) * f;
    k.place(x, height(x, z), z, rnd() * TAU, () => desert.scrub(k, seed + i));
  }
  // the jetty off the west side, boats at anchor round the island
  const ja = -HALF, jx = Math.sin(ja) * shore(ja) * 0.8, jz = Math.cos(ja) * shore(ja) * 0.8;
  k.place(jx, height(jx, jz) - 0.15, jz, ja + Math.PI, () => jetty(k, 34, 3, sea - height(jx, jz) + 0.15, 2, seed, out));
  for (let i = 0; i < 7; i++) {
    const a = rnd() * TAU, d = r * (1.35 + rnd() * 0.9);
    k.place(Math.sin(a) * d, sea, Math.cos(a) * d, rnd() * TAU, () => (i % 3 === 2 ? k.place(0, -0.45, 0, 0, () => props.fishingBoat(k, seed + i)) : speedboat(k, pick(rnd, ["#1f5f9a", "#c8242b", "#2f8f8a", "#f2c62a"]), seed + i)));
  }
  // beach shade and loungers where the boats land
  for (let i = 0; i < 4; i++) {
    const a = ja + (i - 1.5) * 0.35, x = Math.sin(a) * shore(a) * 0.78, z = Math.cos(a) * shore(a) * 0.78;
    k.place(x, height(x, z), z, a, () => { props.beachUmbrella(k, "plastic", pick(rnd, ["#2f7fb8", "#d9372c", "#f2c62a"])); });
    hang(k, out, "sit", x, z, a + Math.PI, 2, 1.2);
  }
  k.lod(2);
  // coral heads in the shallows
  for (let i = 0; i < 40; i++) {
    const a = rnd() * TAU, d = r * (1.08 + rnd() * 0.7), x = Math.sin(a) * d, z = Math.cos(a) * d, y = Math.max(height(x, z), sea - 1.6) + 0.1;
    k.ball(x, y, z, 0.4 + rnd() * 0.7, pick(rnd, ["#c8735a", "#d9a45a", "#8f6aa0", "#b8b06a"]), { seg: 5, squash: 0.45 });
  }
  // the gulls, circling the lighthouse and over the water
  k.lod(1);
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * TAU + rnd() * 0.3, d = 8 + rnd() * r * 1.2, y = 10 + rnd() * 22;
    k.place(Math.sin(a) * d, sea + y, Math.cos(a) * d, a + HALF, () => gull(k));
  }
  hang(k, out, "stroll", 0, 0, 0, 4, r * 0.5);
}

// ---- the catalogue --------------------------------------------------------------------------------

export const CATALOG: Record<string, (k: Kit) => void> = {
  redFort: k => redFort(k),
  saduHouse: k => saduHouse(k),
  nationalMuseum: k => nationalMuseum(k),
  fishMarket: k => fishMarket(k, 44, 22, 34, -1.2),
  karakStall: k => karakStall(k, 3),
  tareqRajab: k => tareqRajab(k),
  qurainMuseum: k => qurainMuseum(k),
  seaClub: k => seaClub(k, 60, 36, { ar: "نادي الشعب البحري", en: "Al-Sha'ab Sea Club" }),
  jetty: k => jetty(k, 30),
  speedboat: k => speedboat(k),
  alKout: k => alKout(k),
  khiranCanals: k => khiranCanals(k),
  companyHouse: k => companyHouse(k),
  oilExhibition: k => oilExhibition(k),
  jahraReserve: k => jahraReserve(k),
  boulevardPark: k => boulevardPark(k),
  murouj: k => murouj(k),
  golf: k => golf(k),
  lighthouse: k => lighthouse(k),
  gull: k => gull(k),
};

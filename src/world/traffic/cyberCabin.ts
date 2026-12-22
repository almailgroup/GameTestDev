import * as THREE from "three";
import { lit } from "../env/shared";
import { carEnvMap } from "./modelCars";
import { CarMesh, PART, type Look, type V3 } from "./carMesh";

/**
 * The Cybertruck's cabin, built (its model has none): the long flat dashboard, pale over dark, with
 * the light line and the air's slot across it; the big landscape screen standing before it with a
 * map, the car on its road and the climate bar on it; seats in pale perforated leather with darker
 * bolsters, on black shells; a rear bench for three; the console with its phone pads, cup holders
 * and armrest; door cards with a grab shelf, speaker and pocket; the rails and the crossbar round
 * the glass roof; mats, pedals and the column.
 *
 * Four materials with their own fine-grained pictures (leather, perforated leather, cloth, moulded
 * plastic), painted here: laid on by where a face is, so every grain's its real size. What shines or
 * glows is in the car material (`trim`).
 */

/** what a cabin's made of: a mesh for each material */
export interface CabinMeshes { leather: CarMesh; perf: CarMesh; cloth: CarMesh; plastic: CarMesh; trim: CarMesh }
export const cabinMeshes = (): CabinMeshes => ({ leather: new CarMesh(), perf: new CarMesh(), cloth: new CarMesh(), plastic: new CarMesh(), trim: new CarMesh() });

const look = (color: string, gloss = 0, glow = 0): Look => ({ color, part: PART.INTERIOR, gloss, glow });
const PALE = look("#c9c8c4"), GREY = look("#8f9193"), MID = look("#63666a"), DARK = look("#33353a"), BLACK = look("#1b1c1f"), CARPET = look("#2b2c2f");
const PIANO = look("#0c0d0f", 0.75), SATIN: Look = { color: "#a9adb1", part: PART.CHROME, gloss: 0.6 }, LINE = look("#e8eef2", 0.3, 0.62);

const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const steps = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

/** a cushion: `c` its middle at the back, `V` up it (or along it), `W` out towards who sits on it (across is +x), half its width low down and at its top, its length and thickness, how far its sides stand out, how many channels are sewn across its middle */
interface Pad { c: V3; V: V3; W: V3; half: [number, number]; long: number; thick: number; wings: number; sewn: number; insert?: number; fine?: number }

/** A cushion: its insert in perforated leather with sewn channels, its raised sides darker, round-edged, closed behind. */
function pad(m: CabinMeshes, p: Pad): void {
  const nu = p.fine ? 18 : 14, nv = Math.max(12, p.sewn * 4), ins = p.insert ?? 0.6, U: V3 = [1, 0, 0];
  // (closer together towards the edges, where it rounds off)
  const us = steps(-1, 1, nu).map(t => Math.sin((t * Math.PI) / 2)), vs = steps(-1, 1, nv).map(t => t * 0.55 + Math.sin((t * Math.PI) / 2) * 0.45);
  const edge = (s: number, q: number) => Math.pow(Math.max(0, 1 - Math.pow(Math.abs(s), q)), 0.4);
  const P = vs.map(v => us.map((u): V3 => {
    const h = p.half[0] + (p.half[1] - p.half[0]) * smooth(-0.2, 1, v), a = Math.abs(u);
    const wing = p.wings * smooth(ins, 0.88, a) * edge(v, 6), sew = a < ins && p.sewn ? 0.007 * Math.pow(Math.abs(Math.cos(((v + 1) / 2) * Math.PI * p.sewn)), 10) * smooth(ins, ins - 0.12, a) : 0;
    const seam = 0.006 * Math.exp(-(((a - ins) / 0.035) ** 2));
    const w = (p.thick + wing - sew - seam) * edge(u, 7) * edge(v, 9);
    return add(add(add(p.c, U, u * h), p.V, (v * p.long) / 2), p.W, w);
  }));
  const middle = (j: number) => Math.abs((us[j]! + us[j + 1]!) / 2) < ins;
  // (which way round the grid's faces look: out along W)
  const flip = p.V[1] * p.W[2] - p.V[2] * p.W[1] < 0;
  m.perf.grid(P, (_i, j) => (middle(j) ? PALE : null), { flip });
  m.leather.grid(P, (_i, j) => (middle(j) ? null : GREY), { flip });
// (its back, flat, a little full)
  m.plastic.grid(P.map((row, i) => row.map((q, j): V3 => {
    const w = (q[1] - p.c[1]) * p.W[1] + (q[2] - p.c[2]) * p.W[2], u = us[j]!, v = vs[i]!;
    return add(q, p.W, -w - (1 - u ** 4) * (1 - v ** 8) * 0.03);
  })), () => BLACK, { flip: !flip });
}

/** A seat (or a place on the bench): cushion, back, headrest on its post. */
function seat(m: CabinMeshes, cx: number, hipY: number, hipZ: number, o: { half: number; back: number; recline: number; head: boolean; wings: number }): void {
  const s = Math.sin(o.recline), c = Math.cos(o.recline), up: V3 = [0, c, -s], out: V3 = [0, s, c];
  // the cushion, a little up at its front
  const k = 0.1, along: V3 = [0, Math.sin(k), Math.cos(k)], rise: V3 = [0, Math.cos(k), -Math.sin(k)];
  pad(m, { c: [cx, hipY - 0.15, hipZ + 0.17], V: along, W: rise, half: [o.half, o.half * 0.97], long: 0.52, thick: 0.075, wings: o.wings * 0.7, sewn: 5 });
  // the back
  const foot: V3 = [cx, hipY - 0.05, hipZ - 0.17];
  pad(m, { c: add(foot, up, o.back / 2), V: up, W: out, half: [o.half * 0.98, o.half * 0.82], long: o.back, thick: 0.075, wings: o.wings, sewn: 7, fine: 1 });
  if (o.head) {
    pad(m, { c: add(add(foot, up, o.back + 0.095), out, 0.012), V: up, W: out, half: [0.135, 0.115], long: 0.17, thick: 0.07, wings: 0, sewn: 0, insert: 0.72 });
    for (const x of [-0.055, 0.055]) m.trim.tube([add(add([cx + x, foot[1], foot[2]], up, o.back - 0.06), out, 0.02), add(add([cx + x, foot[1], foot[2]], up, o.back + 0.06), out, 0.02)], 0.007, SATIN, 6);
  }
}

/** what the body tells the cabin: half its width inside at a height and place along it (`by` in from the skin), each side; the underside of the glass; the wheel's middle; where the driver sits */
export interface CabinRoom {
  inner(side: 1 | -1, y: number, z: number, by: number): number;
  roof(z: number): number;
  wheelAt: V3; tilt: number;
  hip: V3; feet: [number, number]; floor: number; rear: number; back: number;
  /** the driver's door's front and back, along */
  door: [number, number];
  /** the top of the door cards */
  sill: number;
}

/** A door's card from `za` back to `zb`: pale cloth under the sill, the light line, the grab shelf, the dark below with the pocket and the speaker; `by`: how far in from the skin it starts. */
export function doorCard(m: CabinMeshes, side: 1 | -1, za: number, zb: number, room: CabinRoom, by: number, o: { speaker?: boolean; shelf?: boolean } = {}): void {
  if (za - zb < 0.05) return;
  const y0 = room.floor - 0.045, top = room.sill, arm = room.hip[1] + 0.2;
  // (height, how far it stands in, what it's made of from there up)
  const rows: [number, number, "plastic" | "cloth" | "leather", Look][] = [
    [y0, 0, "plastic", DARK], [y0 + 0.03, 0.03, "plastic", DARK], [y0 + 0.17, 0.034, "plastic", DARK], [y0 + 0.19, 0.012, "plastic", DARK],
    [arm - 0.09, 0.008, "plastic", MID], [arm - 0.05, 0.04, "leather", GREY], [arm - 0.012, 0.062, "leather", GREY], [arm + 0.012, 0.055, "leather", GREY], [arm + 0.022, 0.012, "plastic", BLACK],
    [arm + 0.05, 0.004, "cloth", PALE], [top - 0.05, 0.004, "cloth", PALE], [top - 0.02, 0.01, "leather", GREY], [top, 0.004, "leather", GREY],
  ];
  const n = Math.max(4, Math.round((za - zb) / 0.09)), zs = steps(za, zb, n), end = Math.min(0.09, (za - zb) / 4);
  const P = zs.map(z => rows.map(([y, d]): V3 => {
    // (the shelf and the pocket fade in from the card's ends)
    const k = o.shelf === false ? 0 : smooth(0, end, za - z) * smooth(0, end, z - zb);
    return [side * (room.inner(side, y, z, by) - (d > 0.012 ? 0.012 + (d - 0.012) * k : d)), y, z];
  }));
  for (const mat of ["plastic", "cloth", "leather"] as const) m[mat].grid(P, (_i, j) => (rows[j]![2] === mat ? rows[j]![3] : null), { flip: side < 0 });
  // (the window's sill, out to the glass)
  m.leather.grid(zs.map(z => { const x = room.inner(side, top, z, by); return [[side * (x + by - 0.004), top, z], [side * (x - 0.004), top, z]] as V3[]; }), () => GREY, { flip: side > 0 });
  // the light line under the sill
  const line = steps(za - 0.03, zb + 0.03, n);
  m.trim.grid(line.map(z => [arm + 0.028, arm + 0.036].map((y): V3 => [side * (room.inner(side, y, z, by) - 0.0125), y, z])), () => LINE, { flip: side < 0 });
  if (o.speaker) {
    const y = y0 + 0.3, z = za - 0.24, x = room.inner(side, y, z, by) - 0.012;
    m.trim.lathe([side * x, y, z], [-side, 0, 0], [[0.092, -0.004], [0.088, 0.006], [0.078, 0.007]], 24, SATIN);
    m.plastic.lathe([side * x, y, z], [-side, 0, 0], [[0.079, 0.004], [0.04, 0.009], [0.001, 0.01]], 24, BLACK);
  }
}

/** The cabin (all but the driver's door's own card), in the vehicle's frame. */
export function cyberCabin(m: CabinMeshes, room: CabinRoom): void {
  const { wheelAt, hip, floor, back } = room, x = hip[0], [feetY, feetZ] = room.feet;
  const half = (y: number, z: number, by: number) => Math.min(room.inner(1, y, z, by), room.inner(-1, y, z, by));
  const toe = feetZ + 0.2, dash = wheelAt[2] + 0.13, front = 1.88;

  // ---- floor, toe board, firewall; a mat before each place
  {
    const zs = steps(toe, back, 10), w = half(floor + 0.2, toe, 0.1);
    m.cloth.grid(zs.map(z => { const h = half(floor + 0.08, z, 0.08); return [-h, -0.14, 0.14, h].map((a): V3 => [a, floor + (Math.abs(a) < 0.2 ? 0.01 : 0), z]); }), () => CARPET, { flip: true });
    m.cloth.grid([[floor, toe], [0.7, toe + 0.13], [0.86, toe + 0.3], [1.02, front]].map(([y, z]) => [-w, 0, w].map((a): V3 => [a, y!, z!])), () => CARPET, {});
    const mat = (cx: number, z0: number, z1: number, hw: number) => {
      m.plastic.rbox([cx, floor + 0.012, (z0 + z1) / 2], [hw, 0.012, (z1 - z0) / 2], 0.01, BLACK, { k: 1 });
      // (its ribs)
      for (let z = z0 + 0.05; z < z1 - 0.03; z += 0.045) m.plastic.box([cx, floor + 0.026, z], [hw - 0.035, 0.003, 0.008], DARK);
    };
    for (const s of [x, -x]) { mat(s, hip[2] + 0.36, toe - 0.02, 0.23); mat(s, hip[2] - 0.62, hip[2] - 0.24, 0.23); }
  }

  // ---- the dashboard: a pale shelf out to the windscreen, its nose, the slot with the light line in it, the dark pad below
  {
    const rows: [number, number, "plastic" | "leather", Look][] = [
      [1.348, front, "leather", PALE], [1.352, dash + 0.42, "leather", PALE], [1.348, dash + 0.12, "leather", PALE], [1.336, dash + 0.035, "leather", PALE], [1.318, dash + 0.004, "leather", PALE], [1.298, dash - 0.004, "leather", PALE],
      [1.282, dash + 0.006, "plastic", BLACK], [1.274, dash + 0.045, "plastic", BLACK], [1.246, dash + 0.05, "plastic", BLACK], [1.236, dash + 0.012, "leather", MID],
      [1.222, dash, "leather", MID], [1.14, dash + 0.004, "leather", MID], [1.06, dash + 0.035, "leather", MID], [1.0, dash + 0.09, "plastic", BLACK], [0.96, dash + 0.2, "plastic", BLACK], [0.95, dash + 0.45, "plastic", BLACK],
    ];
    const across = steps(-1, 1, 24), P = across.map(u => rows.map(([y, z]): V3 => {
      // (it bows a little away towards its ends, and dips before the driver so the road shows over it)
      const w = half(Math.min(1.33, y), Math.max(z, dash), 0.045);
      return [u * w, y - 0.006 * Math.exp(-(((u * w - x) / 0.16) ** 2)) * (y > 1.29 ? 1 : 0), z + 0.03 * u * u * (z < dash + 0.3 ? 1 : 0)];
    }));
    for (const mat of ["plastic", "leather"] as const) m[mat].grid(P, (_i, j) => (rows[j]![2] === mat ? rows[j]![3] : null), { flip: true });
    // (the light in the slot, all the way across)
    m.trim.grid(across.map(u => { const w = half(1.27, dash, 0.05) - 0.01; return [1.276, 1.281].map((y): V3 => [u * w, y, dash + 0.02 + 0.03 * u * u]); }), () => LINE, { flip: true });
    // (the seam sewn along the shelf)
    m.cloth.grid(across.map(u => { const w = half(1.33, dash, 0.05) - 0.01; return [0.075, 0.08].map((d): V3 => [u * w, 1.3445 - 0.006 * Math.exp(-(((u * w - x) / 0.16) ** 2)), dash + d + 0.03 * u * u]); }), () => MID, { flip: false });
  }

  // ---- the screen in the middle on its foot (its picture's `screen`)
  {
    const s = SCREEN, c = s.at;
    m.trim.rbox(c, [s.half[0] + 0.007, s.half[1] + 0.007, 0.007], 0.006, PIANO, { k: 2, pitch: s.pitch });
    m.plastic.rbox([0, c[1] - 0.02, c[2] + 0.05], [0.06, 0.06, 0.05], 0.015, BLACK, { k: 1, pitch: s.pitch });
  }

  // ---- the console: its walls, the phone pads, the cup holders, the armrest
  {
    const zf = dash + 0.06, zb = hip[2] - 0.32, top = hip[1] + 0.02, hw = 0.135;
    m.plastic.rbox([0, (floor + top) / 2, (zf + zb) / 2], [hw, (top - floor) / 2, (zf - zb) / 2], 0.025, DARK, { k: 2 });
    m.leather.rbox([hw - 0.012, top + 0.004, (zf + zb) / 2], [0.014, 0.012, (zf - zb) / 2 - 0.01], 0.01, GREY, { k: 1 });
    m.leather.rbox([-hw + 0.012, top + 0.004, (zf + zb) / 2], [0.014, 0.012, (zf - zb) / 2 - 0.01], 0.01, GREY, { k: 1 });
    // (up to the dash in front, the two phones' pads leaning on it)
    for (const s of [1, -1]) {
      m.plastic.rbox([s * 0.056, top + 0.036, zf - 0.075], [0.05, 0.007, 0.085], 0.006, BLACK, { k: 1, pitch: -0.42 });
      m.trim.rbox([s * 0.056, top + 0.007, zf - 0.152], [0.046, 0.003, 0.003], 0.002, SATIN, { k: 1 });
    }
    m.plastic.box([0, top + 0.012, zf - 0.02], [0.112, 0.012, 0.05], BLACK);
    for (const z of [dash - 0.22, dash - 0.33]) {
      m.trim.lathe([0, top + 0.001, z], [0, 1, 0], [[0.05, 0], [0.05, 0.006], [0.044, 0.006]], 24, SATIN);
      m.plastic.lathe([0, top + 0.001, z], [0, 1, 0], [[0.044, 0.006], [0.042, -0.002], [0.001, -0.002]], 24, look("#08090a"));
    }
    pad(m, { c: [0, top, hip[2] - 0.12], V: [0, 0, 1], W: [0, 1, 0], half: [0.118, 0.118], long: 0.38, thick: 0.05, wings: 0, sewn: 0, insert: 0.8 });
    // (behind: the air for the back seats, and their own small screen)
    m.trim.rbox([0, top - 0.09, zb - 0.004], [0.1, 0.055, 0.004], 0.004, PIANO, { k: 1 });
    m.trim.panel([0, top - 0.09, zb - 0.009], [-1, 0, 0], [0, 1, 0], 0.092, 0.048, 0.004, look("#5f7f95", 0.6, 0.35), 2);
    m.trim.box([0, top - 0.17, zb - 0.002], [0.09, 0.004, 0.002], SATIN);
  }

  // ---- the seats: two in front, a bench for three behind (low and leaned back under the sloping roof)
  for (const s of [x, -x]) {
    seat(m, s, hip[1], hip[2], { half: 0.255, back: 0.6, recline: 0.3, head: true, wings: 0.045 });
    // (its base on its rails, its shell's switches)
    m.plastic.rbox([s, floor + 0.09, hip[2] + 0.13], [0.2, 0.08, 0.2], 0.03, BLACK, { k: 1 });
    for (const q of [0.19, -0.19]) m.trim.box([s + q, floor + 0.012, hip[2] + 0.12], [0.015, 0.012, 0.27], SATIN);
    m.trim.rbox([s + Math.sign(s) * 0.25, hip[1] - 0.12, hip[2] + 0.16], [0.008, 0.012, 0.07], 0.006, SATIN, { k: 1 });
  }
  {
    const rz = hip[2] - room.rear, y = hip[1] - 0.04, w = Math.min(0.68, half(y, rz, 0.13)), third = (w * 2) / 3;
    for (const [cx, hw, head] of [[third, third / 2, true], [0, third / 2, false], [-third, third / 2, true]] as const) seat(m, cx, y, rz, { half: hw - 0.004, back: 0.55, recline: 0.38, head, wings: head ? 0.02 : 0 });
    m.plastic.box([0, floor + 0.08, rz + 0.16], [w - 0.02, 0.08, 0.2], BLACK);
  }

  // ---- the doors' cards: across from the driver, behind both, and ahead of the driver's
  const [d0, d1] = room.door;
  doorCard(m, -1, d0 + 0.02, d1 + 0.012, room, 0.075, { speaker: true });
  doorCard(m, -1, 1.7, d0 + 0.03, room, 0.075, { shelf: false });
  doorCard(m, 1, 1.7, d0 + 0.03, room, 0.075, { shelf: false });
  for (const s of [1, -1] as const) doorCard(m, s, d1 - 0.1, back, room, 0.075);
  // (the pillars between the doors, from the sill up)
  for (const s of [1, -1] as const) {
    const zs: [number, number] = [d1 - 0.02, d1 - 0.12], ys = steps(room.sill - 0.4, 1.76, 8);
    m.plastic.grid(ys.map(y => zs.map((z): V3 => [s * room.inner(s, y, z - (y > room.sill ? (y - room.sill) * 0.18 : 0), 0.055), y, z - (y > room.sill ? (y - room.sill) * 0.18 : 0)])), () => MID, { flip: s > 0 });
    m.leather.rbox([s * (room.inner(s, 1.5, d1 - 0.1, 0.055) - 0.01), 1.5, d1 - 0.09], [0.012, 0.03, 0.022], 0.01, BLACK, { k: 1 });
  }

  // ---- the back wall, a shelf along its top
  {
    const w = half(floor + 0.2, back, 0.06);
    m.cloth.grid([[floor, back], [1.32, back], [1.6, back + 0.02]].map(([y, z]) => [-w, w].map((a): V3 => [a, y!, z!])), () => MID, {});
  }

  // ---- round the glass roof: a padded rail each side, the crossbar at the peak with the mirror, the visors
  for (const s of [1, -1] as const) {
    const zs = steps(back + 0.03, 1.62, 18);
    m.cloth.grid(zs.map(z => {
      // (slimmer down the windscreen's side: the pillar's trim, out of the driver's sight)
      const y = room.roof(z), e = room.inner(s, y - 0.06, z, 0.02), k = 1 - 0.68 * smooth(0.4, 0.7, z);
      return [[e, y - 0.085 * k], [e - 0.028 * k, y - 0.075 * k], [e - 0.06 * k, y - 0.05 * k], [e - 0.1 * k, y - 0.032 * k], [e - 0.125 * k, y - 0.014]].map(([a, b]): V3 => [s * a!, b!, z]);
    }), () => GREY, { flip: s > 0 });
  }
  {
    const z = 0.364, w = half(1.8, z, 0.09), y = room.roof(z);
    m.cloth.grid(steps(-1, 1, 10).map(u => ([[0.12, 0.052], [0.1, 0.066], [0, 0.044], [-0.09, 0.05], [-0.105, 0.036]] as const).map(([dz, dy]): V3 => [u * w, y - dy + (dz > 0.11 ? 0.012 : 0), z + dz])), () => GREY, { flip: true });
    // (its lamps)
    for (const s of [0.16, -0.16]) m.trim.rbox([s, y - 0.062, z + 0.02], [0.045, 0.005, 0.02], 0.005, look("#f3ede0", 0.4, 0.4), { k: 1 });
    const my = y - 0.118, mz = z + 0.16;
    m.trim.rbox([0, my, mz], [0.125, 0.035, 0.012], 0.011, PIANO, { k: 2, pitch: -0.2 });
    m.trim.panel([0, my - 0.0027, mz - 0.0133], [-1, 0, 0], [0, Math.cos(0.2), -Math.sin(0.2)], 0.115, 0.027, 0.01, { color: "#9fb0bd", part: PART.CHROME, gloss: 0.98 }, 2);
    m.trim.tube([[0, my + 0.02, mz + 0.01], [0, room.roof(mz + 0.05) - 0.01, mz + 0.05]], 0.008, PIANO, 6);
    for (const s of [x, -x]) m.cloth.rbox([s, room.roof(z + 0.22) - 0.03, z + 0.22], [0.17, 0.009, 0.075], 0.008, GREY, { k: 1, pitch: 0.33 });
  }

  // ---- the column from the wheel's hub into the dash, its cowl; the pedals and the foot's rest
  {
    const ax: V3 = [0, Math.sin(room.tilt), -Math.cos(room.tilt)], at = (k: number) => add(wheelAt, ax, -k);
    m.trim.tube([at(0.045), at(0.12)], 0.03, look("#141517", 0.2), 12);
    m.plastic.rbox(at(0.15), [0.05, 0.036, 0.09], 0.03, BLACK, { k: 2, pitch: room.tilt });
    for (const [px, w, h] of [[x - 0.07, 0.034, 0.055], [x + 0.055, 0.05, 0.04]] as const) {
      m.trim.rbox([px, feetY + 0.1, feetZ + 0.12], [w, h, 0.007], 0.006, SATIN, { k: 1, pitch: 0.5 });
      for (let i = -1; i <= 1; i++) m.plastic.box([px, feetY + 0.104 + i * h * 0.5, feetZ + 0.111 + i * h * 0.27], [w * 0.75, 0.004, 0.006], BLACK);
      m.trim.tube([[px, feetY + 0.12, feetZ + 0.13], [px, feetY + 0.3, feetZ + 0.26]], 0.009, look("#232427", 0.3), 6);
    }
    m.plastic.rbox([Math.min(x + 0.23, half(feetY + 0.1, feetZ + 0.1, 0.12) - 0.06), feetY + 0.08, feetZ + 0.12], [0.045, 0.1, 0.012], 0.01, BLACK, { k: 1, pitch: 0.55 });
  }
}

/** The steering wheel (its own frame: the rim in x-y, +z the column towards the driver): the squared-off rim, its two wide spokes with a scroll wheel and buttons each, the hub's pad. */
export function cyberSteer(radius: (angle: number) => number, a: number, tube: number): CarMesh {
  const m = new CarMesh(), RIM = look("#1a1b1e", 0.22), SPOKE = look("#26272b", 0.3), n = 64, seg = 12;
  // (the rim: fuller at the hands, a flattened round)
  const rows: V3[][] = [], nor: V3[][] = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2, r = radius(t), e = 0.01, d = (radius(t + e) - radius(t - e)) / (2 * e), l = Math.hypot(r, d);
    // (square to the rim's line, in its plane)
    const nx = (Math.cos(t) * r + Math.sin(t) * d) / l, ny = (Math.sin(t) * r - Math.cos(t) * d) / l, grip = 1 + 0.12 * Math.exp(-((Math.abs(Math.cos(t)) - 0.93) ** 2) / 0.012);
    rows.push([]); nor.push([]);
    for (let k = 0; k < seg; k++) { const q = (k / seg) * Math.PI * 2, u = Math.cos(q), w = Math.sin(q); rows[i]!.push([Math.cos(t) * r + nx * u * tube * grip, Math.sin(t) * r + ny * u * tube * grip, w * tube * 0.92]); nor[i]!.push([nx * u, ny * u, w]); }
  }
  m.grid(rows, () => RIM, { wrap: true, normals: nor });
  // (a stitch round the inside)
  for (const s of [1, -1]) {
    // a spoke: broad at the hub, into the rim
    const at = (f: number): [number, number, number] => [a * (0.24 + 0.74 * f), 0.05 - 0.018 * f, -0.03 + 0.022 * f * f];
    m.grid(steps(0, 1, 8).map(f => { const [px, h, z] = at(f); return ([[-1, -0.012], [-0.92, 0], [0.92, 0], [1, -0.012]] as const).map(([v, d]): V3 => [s * px, v * h - 0.008, z + d + 0.006]); }), () => SPOKE, { flip: s < 0 });
    m.grid(steps(0, 1, 8).map(f => { const [px, h, z] = at(f); return [-1, 1].map((v): V3 => [s * px, v * h - 0.008, z - 0.012]); }), () => SPOKE, { flip: s > 0 });
    // its scroll wheel, in a slot; two buttons over it, two under, their marks
    const bx = s * a * 0.62;
    m.rbox([bx, -0.008, -0.016], [0.016, 0.02, 0.006], 0.005, PIANO, { k: 1 });
    m.lathe([bx, -0.008, -0.018], [1, 0, 0], [[0.013, -0.0055], [0.0148, -0.004], [0.0148, 0.004], [0.013, 0.0055]], 20, SATIN);
    for (const v of [0.026, -0.042]) for (const u of [-0.014, 0.014]) {
      m.rbox([bx + u, v, -0.0195], [0.011, 0.008, 0.004], 0.003, PIANO, { k: 1 });
      m.panel([bx + u, v, -0.0153], [1, 0, 0], [0, 1, 0], 0.004, 0.0012, 0.001, look("#dfe6ea", 0.2, 0.5), 1);
    }
  }
  // the hub: the pad over it, a groove round it
  m.rbox([0, -0.008, -0.03], [a * 0.33, 0.062, 0.02], 0.02, SPOKE, { k: 3 });
  m.rbox([0, -0.004, -0.018], [a * 0.27, 0.046, 0.016], 0.015, RIM, { k: 3 });
  return m;
}

// ---- the pictures -----------------------------------------------------------------------------------

/** the screen: its middle, half its size, how far it leans back */
export const SCREEN = { at: [0, 1.363, 1.0] as V3, half: [0.205, 0.116] as [number, number], pitch: 0.22 };

type Rgb = [number, number, number];

/** a picture painted by hand (no page needed: the tests have none) */
class Paint {
  readonly data: Uint8Array;
  constructor(readonly w: number, readonly h: number, bg: Rgb) {
    this.data = new Uint8Array(w * h * 4);
    this.rect(0, 0, w, h, bg);
  }
  dot(x: number, y: number, c: Rgb, a = 1): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || a <= 0) return;
    // (rows from the bottom up, as a texture's are)
    const o = ((this.h - 1 - (y | 0)) * this.w + (x | 0)) * 4;
    for (let k = 0; k < 3; k++) this.data[o + k] = Math.round(this.data[o + k]! * (1 - a) + c[k]! * a);
    this.data[o + 3] = 255;
  }
  rect(x: number, y: number, w: number, h: number, c: Rgb, r = 0, a = 1): void {
    for (let j = Math.floor(y); j < y + h; j++) for (let i = Math.floor(x); i < x + w; i++) {
      const dx = Math.max(x + r - i - 0.5, i + 0.5 - (x + w - r), 0), dy = Math.max(y + r - j - 0.5, j + 0.5 - (y + h - r), 0);
      this.dot(i, j, c, r ? a * Math.min(1, Math.max(0, r - Math.hypot(dx, dy) + 0.5)) : a);
    }
  }
  /** a line of joined points, round-ended, only within x0 … x1 */
  line(pts: [number, number][], wide: number, c: Rgb, x0 = 0, x1 = this.w): void {
    for (let k = 1; k < pts.length; k++) {
      const [ax, ay] = pts[k - 1]!, [bx, by] = pts[k]!, l2 = (bx - ax) ** 2 + (by - ay) ** 2 || 1, m = wide / 2 + 1;
      for (let y = Math.floor(Math.min(ay, by) - m); y <= Math.max(ay, by) + m; y++) for (let x = Math.max(x0, Math.floor(Math.min(ax, bx) - m)); x <= Math.min(x1 - 1, Math.max(ax, bx) + m); x++) {
        const t = Math.min(1, Math.max(0, ((x + 0.5 - ax) * (bx - ax) + (y + 0.5 - ay) * (by - ay)) / l2));
        this.dot(x, y, c, Math.min(1, wide / 2 + 0.5 - Math.hypot(x + 0.5 - ax - t * (bx - ax), y + 0.5 - ay - t * (by - ay))));
      }
    }
  }
  /** figures and a few letters, from a 3 × 5 dots' alphabet, each dot `s` across */
  text(t: string, x: number, y: number, s: number, c: Rgb): void {
    for (const ch of t) {
      const g = GLYPHS[ch];
      if (g) for (let r = 0; r < 5; r++) for (let k = 0; k < 3; k++) if ((g[r]! >> (2 - k)) & 1) this.rect(x + k * s, y + r * s, s, s, c);
      x += (ch === "." || ch === ":" ? 2 : 4) * s;
    }
  }
}
const GLYPHS: Record<string, number[]> = {
  0: [7, 5, 5, 5, 7], 1: [2, 6, 2, 2, 7], 2: [7, 1, 7, 4, 7], 3: [7, 1, 7, 1, 7], 4: [5, 5, 7, 1, 1], 5: [7, 4, 7, 1, 7], 6: [7, 4, 7, 5, 7], 7: [7, 1, 1, 1, 1], 8: [7, 5, 7, 5, 7], 9: [7, 5, 7, 1, 7],
  P: [7, 5, 7, 4, 4], R: [6, 5, 6, 5, 5], N: [5, 7, 7, 7, 5], D: [6, 5, 5, 5, 6], k: [4, 5, 6, 5, 5], m: [0, 7, 7, 5, 5], h: [4, 4, 7, 5, 5], "%": [5, 1, 2, 4, 5], "°": [6, 6, 0, 0, 0], ".": [0, 0, 0, 0, 4], ":": [0, 4, 0, 4, 0], "/": [1, 1, 2, 4, 4],
};

/** What's on the screen: the car on its road at the left, a map with the way marked, the climate and the menu along the bottom. */
function screenPicture(): Paint {
  const p = new Paint(768, 432, [17, 20, 24]), left = 236, bar = 372;
  // the map: land, sea, blocks, roads
  p.rect(left, 0, 768 - left, bar, [38, 43, 48]);
  for (let y = 0; y < bar; y++) { const e = 640 + 26 * Math.sin(y / 38) + 14 * Math.sin(y / 13 + 1); p.rect(e, y, 768 - e, 1, [30, 58, 82]); }
  for (let i = 0; i < 9; i++) for (let j = 0; j < 8; j++) { const x = left + 14 + i * 46 + j * 5, y = 8 + j * 47 - i * 4; if (x < 610 && (i * 7 + j * 5) % 6) p.rect(x, y, 34, 34, (i + j) % 5 ? [47, 53, 59] : [42, 62, 50], 4); }
  const roads: [[number, number][], number][] = [
    [[[left, 96], [360, 84], [520, 104], [640, 92]], 9], [[[left, 250], [380, 236], [540, 262], [632, 252]], 9], [[[330, 0], [348, 140], [336, 260], [366, bar]], 9], [[[520, 0], [508, 120], [536, 262], [520, bar]], 11],
    [[[left, 172], [640, 178]], 5], [[[left, 326], [620, 334]], 5], [[[430, 0], [440, bar]], 5], [[[600, 0], [588, 150], [612, 330], [604, bar]], 5], [[[276, 0], [284, bar]], 5],
  ];
  for (const [r, w] of roads) p.line(r, w, [92, 99, 107], left);
  for (const [r, w] of roads) if (w > 6) p.line(r, 1.5, [128, 135, 143], left);
  p.line([[336, 260], [348, 140], [342, 88], [430, 92], [520, 104], [508, 60], [519, 6]], 7, [58, 132, 246], left);
  for (let r = 13; r > 0; r--) p.rect(336 - r, 262 - r, r * 2, r * 2, r > 9 ? [235, 240, 245] : [52, 120, 235], r);
  p.rect(left + 14, 14, 116, 34, [20, 24, 29], 8);
  p.text("2.4 km", left + 26, 21, 4, [230, 236, 241]);
  // the car on its road, from behind and above: the lanes run together ahead
  for (let y = 120; y < bar; y++) { const t = (y - 120) / (bar - 120), w = 22 + 92 * t; p.rect(left / 2 - w, y, w * 2, 1, [27, 31, 36]); }
  for (const s of [-1, 1]) p.line([[left / 2 + s * 22, 120], [left / 2 + s * 114, bar]], 3, [150, 158, 166], 0, left);
  p.rect(left / 2 - 38, 214, 76, 90, [120, 126, 131], 10); p.rect(left / 2 - 31, 226, 62, 26, [24, 28, 33], 5); p.rect(left / 2 - 34, 262, 68, 24, [92, 98, 103], 4); p.rect(left / 2 - 36, 293, 72, 5, [214, 32, 40], 2);
  p.text("0", 106, 30, 9, [240, 244, 247]); p.text("km/h", 92, 86, 3.4, [150, 158, 166]);
  for (const [i, g] of ["P", "R", "N", "D"].entries()) p.text(g, 20, 24 + i * 26, 3.6, i ? [90, 97, 104] : [240, 244, 247]);
  p.text("86%", 184, 24, 3.2, [170, 178, 186]);
  // the bar along the bottom: the warmth each side, what it opens
  p.rect(0, bar, 768, 432 - bar, [12, 14, 17]);
  for (const x of [54, 640]) p.text("22°", x, bar + 18, 5, [226, 232, 237]);
  const icons: Rgb[] = [[70, 76, 83], [58, 132, 246], [64, 176, 104], [70, 76, 83], [214, 146, 52], [70, 76, 83], [176, 74, 84]];
  icons.forEach((c, i) => { p.rect(200 + i * 56, bar + 12, 36, 36, c, 9); p.rect(211 + i * 56, bar + 23, 14, 14, [236, 240, 244], i % 2 ? 7 : 3); });
  return p;
}

/** a fine-grained picture that repeats: a shade of white for each dot from its place */
function grain(n: number, shade: (x: number, y: number) => number): THREE.DataTexture {
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = Math.round(255 * Math.min(1, Math.max(0, shade(x, y)))), o = (y * n + x) * 4; d[o] = d[o + 1] = d[o + 2] = v; d[o + 3] = 255; }
  return finish(new THREE.DataTexture(d, n, n), true);
}
function finish(t: THREE.DataTexture, repeat: boolean): THREE.DataTexture {
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
/** even noise that joins up at the edges of n × n */
function noise(n: number, cells: number, seed: number): (x: number, y: number) => number {
  const v = Array.from({ length: cells * cells }, (_, i) => { const s = Math.sin((i + 1) * 12.9898 + seed * 78.233) * 43758.5453; return s - Math.floor(s); });
  return (x, y) => {
    const u = (x / n) * cells, w = (y / n) * cells, i = Math.floor(u), j = Math.floor(w), a = smooth(0, 1, u - i), b = smooth(0, 1, w - j), g = (p: number, q: number) => v[(q % cells) * cells + (p % cells)]!;
    return g(i, j) * (1 - a) * (1 - b) + g(i + 1, j) * a * (1 - b) + g(i, j + 1) * (1 - a) * b + g(i + 1, j + 1) * a * b;
  };
}

interface Kind { map: THREE.DataTexture; bump: number; rough: number; size: number }
let kinds: Record<Exclude<keyof CabinMeshes, "trim">, Kind> | null = null;
function materialsOf(): NonNullable<typeof kinds> {
  if (kinds) return kinds;
  const a = noise(128, 32, 1), b = noise(128, 48, 2), c = noise(128, 9, 3), hole = (x: number, y: number, n: number) => { const u = (x / n) % 1, v = (y / n) % 1; return Math.hypot(u - 0.5, v - 0.5); };
  const hide = (x: number, y: number) => 0.9 + 0.1 * Math.abs(a(x, y) - 0.5) * 2 - 0.07 * Math.pow(1 - Math.abs(b(x, y) - 0.5) * 2, 6) + 0.03 * c(x, y);
  return kinds = {
    leather: { map: grain(128, hide), bump: 0.6, rough: 0.62, size: 0.1 },
    // (rows of holes 5 mm apart)
    perf: { map: grain(128, (x, y) => hide(x, y) * (0.42 + 0.58 * smooth(0.13, 0.24, Math.min(hole(x, y, 16), hole(x + 8, y + 8, 16))))), bump: 1, rough: 0.7, size: 0.056 },
    cloth: { map: grain(64, (x, y) => 0.8 + 0.12 * Math.sin((x / 64) * Math.PI * 16) * Math.sin((y / 64) * Math.PI * 16) + 0.1 * a(x * 2, y * 2)), bump: 1, rough: 0.96, size: 0.03 },
    plastic: { map: grain(128, (x, y) => 0.86 + 0.14 * b(x, y)), bump: 0.5, rough: 0.78, size: 0.07 },
  };
}

/** One of the cabin's meshes as something to draw: the picture laid on square to the axis a face looks along most. */
function dressed(m: CarMesh, k: Kind, name: string): THREE.Mesh {
  const n = m.pos.length / 3, uv = new Float32Array(n * 2), g = new THREE.BufferGeometry();
  // (a triangle's corners go by their face's own direction, not each its own: no smeared ones at a turn)
  const axis = new Int8Array(n);
  for (let t = 0; t < m.idx.length; t += 3) {
    const s = [0, 1, 2].map(a => Math.abs(m.nor[m.idx[t]! * 3 + a]! + m.nor[m.idx[t + 1]! * 3 + a]! + m.nor[m.idx[t + 2]! * 3 + a]!)), best = s[0]! > s[1]! && s[0]! > s[2]! ? 0 : s[1]! > s[2]! ? 1 : 2;
    for (let q = 0; q < 3; q++) axis[m.idx[t + q]!] = best;
  }
  for (let i = 0; i < n; i++) { const [a, b] = ([[2, 1], [0, 2], [0, 1]] as const)[axis[i]!]!; uv[i * 2] = m.pos[i * 3 + a]! / k.size; uv[i * 2 + 1] = m.pos[i * 3 + b]! / k.size; }
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(m.pos), 3));
  g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(m.nor), 3));
  g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(m.col), 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(n > 65535 ? new THREE.BufferAttribute(new Uint32Array(m.idx), 1) : new THREE.BufferAttribute(new Uint16Array(m.idx), 1));
  const mat = lit(new THREE.MeshStandardMaterial({ name, vertexColors: true, map: k.map, bumpMap: k.map, bumpScale: k.bump, roughness: k.rough, metalness: 0, side: THREE.DoubleSide }));
  // (the same sky as the other models reflect: daylight comes in all round, through the glass roof too)
  mat.envMap = carEnvMap();
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = name;
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** The cabin's textured parts as one object (its screen lit, if it has it); the trim's apart, for the car material. */
export function cabinObject(m: CabinMeshes, name: string, screen: boolean): THREE.Object3D {
  const o = new THREE.Group(), ks = materialsOf();
  o.name = name;
  for (const k of ["leather", "perf", "cloth", "plastic"] as const) if (m[k].idx.length) o.add(dressed(m[k], ks[k], k));
  if (screen) {
    const pic = screenPicture(), t = finish(new THREE.DataTexture(pic.data as Uint8Array<ArrayBuffer>, pic.w, pic.h), false), g = new THREE.PlaneGeometry(SCREEN.half[0] * 2, SCREEN.half[1] * 2);
    const mat = lit(new THREE.MeshStandardMaterial({ name: "screen", color: 0x05070a, roughness: 0.25, metalness: 0, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.85 }));
    const s = new THREE.Mesh(g, mat);
    s.name = "screen";
    // (towards the seats, leaning back)
    s.rotation.set(-SCREEN.pitch, Math.PI, 0, "YXZ");
    const c = Math.cos(SCREEN.pitch), sn = Math.sin(SCREEN.pitch);
    s.position.set(SCREEN.at[0], SCREEN.at[1] + sn * 0.0082, SCREEN.at[2] - c * 0.0082);
    s.castShadow = s.receiveShadow = true;
    o.add(s);
  }
  return o;
}

import * as THREE from "three";
import { measuresOf } from "./measures";

/**
 * What's seen through the windows of the traffic and the parked cars: each car's cabin, worked out
 * dot by dot along the line of sight in the glass's own shader (carMaterial.ts), so it costs no
 * triangles and no drawing of its own: the dashboard and the steering wheel, each row of seats where
 * the model really has them (measured.ts), in the colours of its own cabin, the doors' insides and
 * the roof lining, the daylight through the windows across the car; and whoever's aboard: a head and
 * shoulders in each taken seat, in white dishdasha and ghutra, a black abaya, a shirt. Close by, the
 * near model's real cabin and its people take over (TrafficCabs.ts), in the same places.
 *
 * Each model has a row of numbers in one small picture (`cabinRow`); each car says which row, who's
 * aboard (`aboardBits`) and its own number.
 */

const WIDE = 8;
let rows = 64;
const taken = new Map<string, number>(), spare: number[] = [];
const newPicture = (n: number): THREE.DataTexture => {
  const t = new THREE.DataTexture(new Float32Array(WIDE * n * 4), WIDE, n, THREE.RGBAFormat, THREE.FloatType);
  t.name = "cabins";
  t.needsUpdate = true;
  return t;
};
/** the picture, as the shader's handed it */
export const cabinPicture = { value: newPicture(rows) };

/** a cabin's colours, as they are close by (linear): the seats, the dashboard, the doors' insides, the roof lining */
export interface CabinColours { seat: number[]; dash: number[]; trim: number[]; roof: number[] }
const PLAIN: CabinColours = { seat: [0.05, 0.048, 0.045], dash: [0.022, 0.022, 0.024], trim: [0.05, 0.048, 0.045], roof: [0.3, 0.29, 0.27] };

const GLASS = 2;

/** Where a shape's windows are: how wide the cabin is at them, their foot and top at the sides, how far forward and back they go. */
function windowsOf(g: THREE.BufferGeometry): { half: number; low: number; top: number; front: number; back: number } | null {
  const p = g.getAttribute("position"), n = g.getAttribute("normal"), part = g.getAttribute("aPart"), side: number[] = [], ys: number[] = [], zs: number[] = [];
  for (let i = 0; i < p.count; i++) {
    if (Math.round(part.getX(i)) !== GLASS) continue;
    zs.push(p.getZ(i));
    if (Math.abs(n.getX(i)) > 0.7) { side.push(Math.abs(p.getX(i))); ys.push(p.getY(i)); }
  }
  if (zs.length < 12 || ys.length < 6) return null;
  const at = (l: number[], q: number): number => l.sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * q))]!;
  return { half: at(side, 0.8), low: at(ys, 0.06), top: at(ys, 0.95), front: at(zs, 0.995), back: at(zs, 0.005) };
}

/** A model's row in the picture (made the first time, from its measures and its middling shape). */
export function cabinRow(id: string, shape: THREE.BufferGeometry, size: { length: number; width: number; height: number }, colours?: CabinColours | null): number {
  const had = taken.get(id);
  if (had !== undefined) return had;
  const row = spare.pop() ?? taken.size;
  if (row >= rows) {
    const old = cabinPicture.value;
    rows *= 2;
    const t = newPicture(rows);
    (t.image.data as unknown as Float32Array).set(old.image.data as unknown as Float32Array);
    cabinPicture.value = t;
    old.dispose();
  }
  taken.set(id, row);
  const m = measuresOf(id)?.cabin.cabin, w = windowsOf(shape) ?? { half: size.width * 0.42, low: size.height * 0.58, top: size.height * 0.92, front: size.length * 0.2, back: -size.length * 0.35 };
  const hip = m?.hip ?? [size.width * 0.2, size.height * 0.42, 0], roof = Math.min(size.height - 0.03, (m?.roof ?? w.top + 0.06) + 0.02), c = colours ?? PLAIN;
  const d = cabinPicture.value.image.data as unknown as Float32Array, o = row * WIDE * 4;
  const set = (k: number, x: number, y: number, z: number, q: number): void => { d[o + k * 4] = x; d[o + k * 4 + 1] = y; d[o + k * 4 + 2] = z; d[o + k * 4 + 3] = q; };
  // (the dashboard: from about a forearm ahead of the hips to the foot of the windscreen)
  const dash = hip[2]! + 0.62;
  set(0, w.half - 0.05, w.low, roof, hip[1]! - 0.42);
  set(1, dash, Math.max(w.front - 0.1, dash + 0.3), w.back + 0.06, hip[0]!);
  // each row of seats: how far out they are, the hips' height, their backs' front face, how many abreast
  const seats = [{ row: 0, side: 1, hip, back: m?.seats?.find(s => s.row === 0)?.back }, ...(m?.seats ?? [])];
  for (let r = 0; r < 3; r++) {
    const its = seats.filter(s => s.row === r), out = its.find(s => s.side) ?? its[0];
    if (!out) set(2 + r, 0, 0, 0, 0);
    else set(2 + r, Math.abs(out.hip[0]!), out.hip[1]!, out.back ? out.back[0]! : out.hip[2]! - 0.12, r === 0 ? 2 : Math.max(2, its.length));
  }
  set(5, c.seat[0]!, c.seat[1]!, c.seat[2]!, 0.18);
  set(6, c.dash[0]!, c.dash[1]!, c.dash[2]!, hip[1]! + 0.28);
  set(7, c.trim[0]!, c.trim[1]!, c.trim[2]!, hip[2]! + 0.42);
  cabinPicture.value.needsUpdate = true;
  return row;
}

/** A model's gone: its row's the next one's. */
export function dropCabin(id: string): void {
  const r = taken.get(id);
  if (r === undefined) return;
  taken.delete(id);
  spare.push(r);
}

/** who's aboard, as the shader reads it: a bit for each seat, its row (0 … 2) and side (1 the driver's, −1 the other, 0 the middle) */
export function aboardBits(seats: Iterable<{ row: number; side: number }>): number {
  let b = 0;
  for (const s of seats) if (s.row < 3) b |= 1 << (s.row * 3 + (s.side > 0 ? 0 : s.side < 0 ? 1 : 2));
  return b;
}
/** just the driver */
export const DRIVER_BIT = 1;

/** what's on a driver's head, as it's seen from another car */
export const HEAD = { hair: 0, white: 1, checked: 2, black: 3, cap: 4 } as const;
/**
 * A driver at a glance: what they have on and on their head, as they're dressed when they're seen
 * close by (drive/TrafficCabs.ts), so it's the same person at the wheel all the way. Goes with the
 * seats' bits: the clothes' colour in 4 bits each of red, green and blue, then the head's (`HEAD`), plus one.
 */
export function glance(cloth: string, head: number): number {
  const n = parseInt(cloth.slice(1, 7), 16), q = (s: number): number => Math.round(((n >> s) & 255) / 17);
  return ((head + 1) * 4096 + q(16) * 256 + q(8) * 16 + q(0)) * 512;
}

export const CABIN_PARS = /* glsl */ `
uniform highp sampler2D uCabins;
/** where a line meets a box, from outside (or −1), and which way the face it meets looks */
float cabBox(vec3 o, vec3 inv, vec3 c, vec3 h, out vec3 n) {
  vec3 a = (c - o) * inv, k = abs(inv) * h, t1 = a - k, t2 = a + k;
  float near = max(max(t1.x, t1.y), t1.z), far = min(min(t2.x, t2.y), t2.z);
  n = -sign(inv) * step(vec3(near), t1);
  return near < far && far > 0.0 ? max(near, 0.0) : -1.0;
}
/** the same for a ball stretched to r */
float cabBall(vec3 o, vec3 d, vec3 c, vec3 r, out vec3 n) {
  vec3 q = (o - c) / r, e = d / r;
  float a = dot(e, e), b = dot(q, e), k = b * b - a * (dot(q, q) - 1.0);
  if (k < 0.0) return -1.0;
  float t = (-b - sqrt(k)) / a;
  n = normalize((q + e * t) / r);
  return t;
}
/** the cabin along a line of sight d from o on its glass; beyond: what's across it; day: how light it is out */
vec3 carCabin(vec3 o, vec3 d, vec4 car, vec3 beyond, float day) {
  int row = int(car.w + 0.5), bits = int(car.y + 0.5);
  vec4 A = texelFetch(uCabins, ivec2(0, row), 0), B = texelFetch(uCabins, ivec2(1, row), 0);
  vec4 seat = texelFetch(uCabins, ivec2(5, row), 0), dash = texelFetch(uCabins, ivec2(6, row), 0), trim = texelFetch(uCabins, ivec2(7, row), 0);
  vec3 lo = vec3(-A.x, A.w, B.z), hi = vec3(A.x, A.z, B.y), inv = 1.0 / (d + (step(vec3(0.0), d) * 2.0 - 1.0) * 1e-4);
  vec3 p = clamp(o, lo + 0.004, hi - 0.004), n = vec3(0.0, 1.0, 0.0), m, col;
  // the shell: the floor, the roof lining, the doors' insides; over their tops and past the dashboard, the windows
  vec3 out3 = (mix(lo, hi, step(vec3(0.0), d)) - p) * inv;
  float best = min(out3.x, min(out3.y, out3.z)), h;
  vec3 q = p + d * best;
  bool open = best < out3.y && q.y > A.y + 0.02;
  if (best == out3.y) { col = d.y > 0.0 ? vec3(0.2, 0.19, 0.175) : trim.rgb * 0.5; n = vec3(0.0, -sign(d.y), 0.0); }
  else { col = trim.rgb; n = vec3(-sign(d.x), 0.0, 0.0); }
  // the dashboard
  h = cabBox(p, inv, vec3(0.0, A.y - 0.27, (B.x + hi.z) * 0.5 + 0.2), vec3(A.x, 0.28, (hi.z - B.x) * 0.5 + 0.2), m);
  if (h >= 0.0 && h < best) { best = h; col = dash.rgb; n = m; open = false; }
  // the steering wheel
  { vec3 c = vec3(B.w, dash.w, trim.w), wn = vec3(0.0, 0.42, -0.907); float t = dot(c - p, wn) / dot(d, wn); vec3 r = p + d * t - c;
    if (t > 0.0 && t < best && abs(length(r) - seat.w) < 0.017) { best = t; col = vec3(0.012); n = wn; open = false; } }
  for (int r = 0; r < 3; r++) {
    vec4 S = texelFetch(uCabins, ivec2(2 + r, row), 0);
    if (S.w < 0.5) continue;
    // (past the front seats, a bench: one back right across, its head rests apart)
    if (r > 0) {
      h = cabBox(p, inv, vec3(0.0, S.y + 0.24, S.z - 0.07), vec3(min(S.x + 0.27, A.x), 0.34, 0.075), m);
      if (h >= 0.0 && h < best) { best = h; col = seat.rgb; n = m; open = false; }
    }
    for (int k = 0; k < 3; k++) {
      if (k == 2 && S.w < 2.5) continue;
      float x = k == 0 ? S.x : k == 1 ? -S.x : 0.0;
      if (r == 0) {
        h = cabBox(p, inv, vec3(x, S.y + 0.24, S.z - 0.07), vec3(0.235, 0.35, 0.07), m);
        if (h >= 0.0 && h < best) { best = h; col = seat.rgb; n = m; open = false; }
      }
      h = cabBox(p, inv, vec3(x, S.y + 0.7, S.z - 0.09), vec3(0.125, 0.085, 0.04), m);
      if (h >= 0.0 && h < best) { best = h; col = seat.rgb * 0.92; n = m; open = false; }
      if (((bits >> (r * 3 + k)) & 1) == 0) continue;
      // whoever's sat there
      float who = fract(car.z * 7.13 + float(r * 3 + k) * 0.377), what = fract(who * 9.7);
      bool robed = who < 0.42, veiled = who > 0.78 && (r > 0 || k > 0);
      int seen = r == 0 && k == 0 ? bits >> 9 : 0, on = (seen >> 12) - 1;
      if (seen > 0) { robed = on == 1 || on == 2; veiled = on == 3; if (robed) what = on == 2 ? 0.1 : 0.9; }
      vec3 cloth = seen > 0 ? pow(vec3((seen >> 8) & 15, (seen >> 4) & 15, seen & 15) / 15.0, vec3(2.2)) : robed ? vec3(0.62, 0.61, 0.58) : veiled ? vec3(0.012) : what < 0.4 ? vec3(0.3, 0.33, 0.38) : what < 0.7 ? vec3(0.05, 0.07, 0.12) : vec3(0.35, 0.12, 0.07);
      h = cabBall(p, d, vec3(x, S.y + 0.27, S.z + 0.12), vec3(0.225, 0.3, 0.14), m);
      if (h > 0.0 && h < best) { best = h; col = cloth; n = m; open = false; }
      vec3 c = vec3(x, S.y + 0.67, S.z + 0.14);
      h = cabBall(p, d, c, vec3(0.088, 0.122, 0.1), m);
      if (h > 0.0 && h < best) {
        vec3 f = p + d * h - c;
        bool face = f.z > 0.018 && f.y < 0.055;
        best = h; n = m; open = false;
        col = face ? vec3(0.34, 0.19, 0.12) : on == 4 ? cloth * 0.7 : robed ? vec3(0.62, 0.6, 0.57) : veiled ? vec3(0.012) : vec3(0.02, 0.015, 0.012);
      }
      if (robed || veiled) {
        // (the cloth over the shoulders, behind the face)
        h = cabBall(p, d, c + vec3(0.0, -0.05, -0.035), vec3(0.125, 0.17, 0.1), m);
        if (h > 0.0 && h < best) { best = h; n = m; open = false; col = robed ? (what < 0.25 ? vec3(0.42, 0.1, 0.09) : vec3(0.62, 0.6, 0.57)) : vec3(0.012); }
      }
    }
  }
  if (open) return beyond;
  // (daylight in at the windows: most on what faces up or out to them near the glass, least down by the floor)
  float deep = clamp((p.y + d.y * best - A.w) / (A.z - A.w), 0.0, 1.0);
  return col * day * (0.13 + 0.2 * deep) * (0.72 + 0.42 * n.y + 0.2 * abs(n.x)) + col * 0.012;
}`;

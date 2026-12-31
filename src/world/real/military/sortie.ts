import { FIELD, wayIn, wayOut } from "./base/field";
import type { JetId } from "./types";

/**
 * A sortie, worked out whole before it's flown: from the runway's end up, round its waypoints and down again, as a line through the air
 * with a speed all along it, then as where the leader is every quarter of a second, how it leans and how hard its engines work. How it
 * leans comes from how it turns, as a real one's does: the wings carry its weight and the turn together.
 *
 * Metres, x east, y up, z south. Yaw about y (nose +z), pitch + nose up, roll + to the right.
 */
export const G = 9.81;
/** How each flies here: metres a second to lift off, over the threshold and on patrol; m/s² it gathers speed at (rolling, with all it has), dry at
 *  most, and brakes; the hardest climb (its slope); the tightest turn's radius, m; whether it has a burner. */
export const WAYS: Record<JetId, { lift: number; land: number; patrol: number; dash: number; push: number; dry: number; brake: number; climb: number; turn: number; burner: boolean }> = {
  f16: { lift: 78, land: 71, patrol: 215, dash: 322, push: 8.6, dry: 5.4, brake: 2.7, climb: 0.3, turn: 1250, burner: true },
  f15: { lift: 80, land: 72, patrol: 215, dash: 324, push: 7.8, dry: 4.9, brake: 2.8, climb: 0.3, turn: 1300, burner: true },
  f18: { lift: 76, land: 69, patrol: 210, dash: 320, push: 7.2, dry: 4.7, brake: 2.8, climb: 0.27, turn: 1200, burner: true },
  a10: { lift: 64, land: 62, patrol: 140, dash: 160, push: 3.6, dry: 3.6, brake: 2.4, climb: 0.1, turn: 1100, burner: false },
  b52: { lift: 80, land: 72, patrol: 165, dash: 170, push: 2.3, dry: 2.3, brake: 2.2, climb: 0.075, turn: 4800, burner: false },
  e767: { lift: 80, land: 72, patrol: 190, dash: 195, push: 2.4, dry: 2.4, brake: 2.2, climb: 0.085, turn: 5200, burner: false },
};
/** a place to fly over: x, z, height above the sea, and `dash`: from here to the next at full speed, burners lit */
export interface Way { x: number; z: number; y: number; dash?: boolean; /** how wide it turns there, m (else as its kind does) */ r?: number }

/** where the leader is, `DT` apart: the numbers of one moment, `N` of them */
export const DT = 0.25, N = 13;
const [X, Y, Z, YAW, PITCH, ROLL, SPEED, THRUST, BURNER, GEAR, FLAP, LOAD, RATE] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
export interface Track { id: JetId; at: Float32Array; /** s */ time: number; /** s from the start: off the ground, on it again */ off: number; on: number }
export interface Moment { x: number; y: number; z: number; yaw: number; pitch: number; roll: number; speed: number; thrust: number; burner: number; gear: number; flap: number; /** g on the wings */ g: number; /** rad/s it's rolling, + to the right */ rate: number }
export const moment = (): Moment => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, speed: 0, thrust: 0, burner: 0, gear: 1, flap: 0, g: 1, rate: 0 });

const STEP = 20, clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x)), ease = (t: number) => { const k = clamp(t, 0, 1); return k * k * (3 - 2 * k); };
/** each number the mean of those within `r` places, three times over: a soft bell */
function soften(a: Float64Array, r: number, times = 3): Float64Array {
  let from = a;
  for (let k = 0; k < times; k++) { const to = new Float64Array(a.length), n = a.length; let sum = 0, c = 0; for (let i = 0; i < Math.min(n, r); i++) { sum += from[i]!; c++; } for (let i = 0; i < n; i++) { if (i + r < n) { sum += from[i + r]!; c++; } if (i - r - 1 >= 0) { sum -= from[i - r - 1]!; c--; } to[i] = sum / c; } from = to; }
  return from;
}

/** straight from place to place, each corner an arc: `r` m, and wider the less it turns, so a small change of heading's a gentle one */
function bends(p: readonly [number, number][], wide: (i: number) => number): [number, number][] {
  const out: [number, number][] = [p[0]!];
  for (let i = 1; i + 1 < p.length; i++) {
    const [ax, az] = p[i - 1]!, [bx, bz] = p[i]!, [cx, cz] = p[i + 1]!, la = Math.hypot(bx - ax, bz - az), lc = Math.hypot(cx - bx, cz - bz), ux = (bx - ax) / la, uz = (bz - az) / la, wx = (cx - bx) / lc, wz = (cz - bz) / lc, a = Math.acos(clamp(ux * wx + uz * wz, -1, 1));
    if (a < 0.01) { out.push(p[i]!); continue; } const r = wide(i);
    const cut = Math.min(r * clamp(1.5 / a, 1, 3.2) * Math.tan(a / 2), la * 0.49, lc * 0.49), R = cut / Math.tan(a / 2), s = Math.sign(ux * wz - uz * wx), sx = bx - ux * cut, sz = bz - uz * cut, ox = sx - uz * R * s, oz = sz + ux * R * s, n = Math.max(2, Math.ceil(R * a / STEP));
    for (let k = 0; k <= n; k++) { const q = a * k / n * s, px = sx - ox, pz = sz - oz; out.push([ox + px * Math.cos(q) - pz * Math.sin(q), oz + px * Math.sin(q) + pz * Math.cos(q)]); }
  }
  out.push(p[p.length - 1]!); return out;
}

/** the runway's ends and the way along it (taking off to the north-west, landing the same way) */
const A = FIELD.runway.a, B = FIELD.runway.b, L = FIELD.runway.length, DX = (B.x - A.x) / L, DZ = (B.z - A.z) / L;
const on = (d: number): [number, number] => [A.x + DX * d, A.z + DZ * d];
/** where it stops at the start, and where it meets the runway coming home (m from the 32 end) */
export const LINE_UP = 90, TOUCH = 320;

export function fly(id: JetId, ways: readonly Way[], w = WAYS[id]): Track {
  const heavy = id === "b52" || id === "e767", r = w.turn, home = (heavy ? L : L / 2 + 750) - 90, out = 7600 + r, last = ways[ways.length - 1]!;
  // up and away to the east of the runway, round the waypoints, and on to a long straight way in
  const EX = -DZ, EZ = DX, side = (ways[0]!.x - B.x) * EX + (ways[0]!.z - B.z) * EZ > 0 ? 1 : -1, off1 = on(L + 1200 + r), p: [number, number][] = [on(LINE_UP), off1, [off1[0] + EX * side * r * 2.2, off1[1] + EZ * side * r * 2.2]];
  const y1 = FIELD.top + (heavy ? 420 : 520), way: { p: [number, number]; y: number; dash: boolean }[] = [{ p: off1, y: y1, dash: false }, { p: p[2]!, y: y1 + 120, dash: false }];
  for (const q of ways) { p.push([q.x, q.z]); way.push({ p: [q.x, q.z], y: q.y, dash: !!q.dash }); }
  const fin = on(-out); p.push(fin); way.push({ p: fin, y: Math.min(last.y, FIELD.top + Math.tan(0.0524) * (out + TOUCH)), dash: false }); p.push(on(home));
  const line = bends(p, i => ways[i - 3]?.r ?? r), n0 = line.length;
  // a point every STEP
  const run = new Float64Array(n0); for (let i = 1; i < n0; i++) run[i] = run[i - 1]! + Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]);
  const n = Math.floor(run[n0 - 1]! / STEP) + 1; let xs = new Float64Array(n), zs = new Float64Array(n);
  for (let i = 0, j = 1; i < n; i++) { const s = i * STEP; while (j < n0 - 1 && run[j]! < s) j++; const k = (s - run[j - 1]!) / Math.max(1e-6, run[j]! - run[j - 1]!); xs[i] = line[j - 1]![0] + (line[j]![0] - line[j - 1]![0]) * k; zs[i] = line[j - 1]![1] + (line[j]![1] - line[j - 1]![1]) * k; }
  // (into and out of its turns gently: about two seconds to roll)
  const bell = Math.round(w.patrol * (heavy ? 2.2 : 0.8) / STEP); const ends = 3 * bell + 3;
  // (both ends carried on straight while it's done, or they'd be drawn in)
  const smooth = (a: Float64Array): Float64Array => { const b = new Float64Array(n + 2 * ends); for (let i = 0; i < b.length; i++) { const j = i - ends; b[i] = j < 0 ? a[0]! + (a[1]! - a[0]!) * j : j >= n ? a[n - 1]! + (a[n - 1]! - a[n - 2]!) * (j - n + 1) : a[j]!; } return soften(b, bell).slice(ends, ends + n); };
  xs = smooth(xs) as typeof xs; zs = smooth(zs) as typeof zs;
  // each waypoint's place along it; the height wanted between them
  const want = new Float64Array(n), dash = new Uint8Array(n), stop = n - 1, touch = stop - Math.round((home - TOUCH) / STEP); let from = 0, y = FIELD.top, d0 = false;
  for (const q of way) {
    let at = from, least = Infinity; for (let i = from; i < n; i++) { const d = (xs[i]! - q.p[0]) ** 2 + (zs[i]! - q.p[1]) ** 2; if (d < least) { least = d; at = i; } else if (d > least + 4 * r * r && least < 2.5 * r * r) break; }
    for (let i = from; i <= at; i++) { want[i] = y + (q.y - y) * ease((i - from) / Math.max(1, at - from)); dash[i] = d0 ? 1 : 0; } from = at + 1; y = q.y; d0 = q.dash;
  }
  const glide = (i: number): number => { const d = Math.max(0, touch - i) * STEP; return FIELD.top + 0.0524 * d * d / (d + 70); };
  for (let i = from; i < n; i++) want[i] = Math.min(y, glide(i));
  // how fast: what's wanted, then no more than it can gather, or lose
  const V = new Float64Array(n), slow = w.land * 1.3;
  for (let i = 0; i < n; i++) { const left = (touch - i) * STEP; V[i] = i >= touch ? w.land : left < 2500 ? w.land * (1 + 0.12 * left / 2500) : left < 11000 ? slow + (w.patrol - slow) * ease((left - 2500) / 8500) : dash[i] ? w.dash : w.patrol; }
  V[0] = 0.5; V[stop] = heavy ? 9 : 11;
  const fast = (v: number) => w.push * (v < w.lift * 1.6 ? 1 : Math.max(heavy ? 0.12 : 0.4, 1 - (v - w.lift * 1.6) / (w.dash * 1.15 - w.lift * 1.6)));
  for (let i = 1; i < n; i++) V[i] = Math.min(V[i]!, Math.sqrt(V[i - 1]! ** 2 + 2 * STEP * fast(V[i - 1]!)));
  for (let i = n - 2; i >= 0; i--) V[i] = Math.min(V[i]!, Math.sqrt(V[i + 1]! ** 2 + 2 * STEP * (i >= touch ? w.brake : heavy ? 1.6 : 4.5)));
  // its height: held on the ground till it's fast enough, then after what's wanted, its nose never jerked
  const H = new Float64Array(n); let h = FIELD.top, slope = 0, lift = 0; while (lift < n - 1 && V[lift]! < w.lift) lift++;
  for (let i = 0; i < n; i++) {
    if (i <= lift) { H[i] = h; continue; }
    const wanted = clamp((want[Math.min(stop, i + 1)]! - want[i]!) / STEP + (want[i]! - h) / 900, heavy ? -0.09 : -0.16, w.climb); slope += (wanted - slope) * Math.min(1, STEP / (V[i]! * (heavy ? 3 : 1.6)));
    h = Math.max(FIELD.top, h + slope * STEP); const d = (touch - i) * STEP; H[i] = d < 3200 ? glide(i) + (h - glide(i)) * ease((d - 1400) / 1800) : h; if (d < 3200) h = H[i]!;
  }
  // when it's where
  const T = new Float64Array(n); for (let i = 1; i < n; i++) T[i] = T[i - 1]! + 2 * STEP / (V[i]! + V[i - 1]!);
  const m = Math.floor(T[n - 1]! / DT) + 1, at = new Float32Array(m * N), px = new Float64Array(m), py = new Float64Array(m), pz = new Float64Array(m), pv = new Float64Array(m), pd = new Float64Array(m), tOff = T[lift]!, tOn = T[touch]!;
  // (from a stand: the first metres by the pull itself, not by a straight line between two points)
  for (let i = 0, j = 1; i < m; i++) {
    const t = i * DT; while (j < n - 1 && T[j]! < t) j++; const v0 = V[j - 1]!, v1 = V[j]!, span = T[j]! - T[j - 1]!, q = t - T[j - 1]!, k = clamp((v0 * q + (v1 - v0) * q * q / (2 * span)) / STEP, 0, 1);
    px[i] = xs[j - 1]! + (xs[j]! - xs[j - 1]!) * k; pz[i] = zs[j - 1]! + (zs[j]! - zs[j - 1]!) * k; py[i] = H[j - 1]! + (H[j]! - H[j - 1]!) * k; pv[i] = v0 + (v1 - v0) * q / span; pd[i] = dash[j]!;
  }
  const mid = Math.round(2 / DT), yaw = new Float64Array(m), roll = new Float64Array(m), pitch = new Float64Array(m), load = new Float64Array(m), th = new Float64Array(m), bu = new Float64Array(m);
  const x2 = soften(px, 2, 2), y2 = soften(py, 2, 2), z2 = soften(pz, 2, 2); let turn = 0, prev = FIELD.runway.yaw;
  for (let i = 0; i < m; i++) {
    const a = Math.max(0, i - 2), b = Math.min(m - 1, i + 2), t = i * DT, air = t > tOff && t < tOn, dx = x2[b]! - x2[a]!, dz = z2[b]! - z2[a]!, flat = Math.hypot(dx, dz);
    const y0 = t < tOff + 1 || flat < 1 || t > tOn ? FIELD.runway.yaw : Math.atan2(dx, dz); turn += Math.round((prev - y0 - turn) / (2 * Math.PI)) * 2 * Math.PI; yaw[i] = prev = y0 + turn;
    if (i > 1 && i < m - 2) {
      const c = 1 / (4 * DT * DT), ax = (x2[b]! - 2 * x2[i]! + x2[a]!) * c, ay = (y2[b]! - 2 * y2[i]! + y2[a]!) * c, az = (z2[b]! - 2 * z2[i]! + z2[a]!) * c, left = ax * Math.cos(y0) - az * Math.sin(y0);
      roll[i] = air ? Math.atan2(-left, G + ay) : 0; load[i] = air ? Math.hypot(left, G + ay) / G : 1;
      const slope = (y2[b]! - y2[a]!) / (4 * DT) / Math.max(20, pv[i]!), v = pv[i]!, gain = (pv[b]! - pv[a]!) / (4 * DT);
      // (the slower and the harder it's working, the higher its nose above its way)
      pitch[i] = air ? Math.atan(slope) + clamp(0.15 * (w.land / v) ** 2 * load[i]! + 0.012, 0, 0.24) : t > tOn ? 0.15 * Math.exp(-(t - tOn) / 1.6) : 0.12 * ease((v - w.lift * 0.86) / (w.lift * 0.14));
      const need = (gain + G * slope + 0.45 + 1.1 * (v / w.patrol) ** 2 + 0.3 * load[i]! ** 2) / (w.dry + 0.6); th[i] = t > tOn ? 0.05 : clamp(need, 0.06, 1);
      // (its burners: down the runway and up till it's well away, and wherever it's flat out)
      bu[i] = w.burner && (t < tOff + 11 || pd[i]! > 0) ? 1 : 0; if (bu[i]) th[i] = 1;
    } else { load[i] = 1; th[i] = i < 3 ? 1 : 0.05; bu[i] = w.burner && i < 3 ? 1 : 0; }
  }
  const R = soften(roll, heavy ? mid : 3), P = soften(pitch, 2), Gs = soften(load, 2), Th = soften(th, 2), Bu = soften(bu, 1, 2), Yw = soften(yaw, 2, 2);
  for (let i = 0; i < m; i++) {
    const t = i * DT, o = i * N, left = tOn - t;
    at[o + X] = px[i]!; at[o + Y] = py[i]!; at[o + Z] = pz[i]!; at[o + YAW] = Yw[i]!; at[o + PITCH] = P[i]!; at[o + ROLL] = R[i]!; at[o + SPEED] = pv[i]!; at[o + THRUST] = Th[i]!; at[o + BURNER] = Bu[i]!;
    at[o + GEAR] = t < tOff + 60 ? 1 - clamp((t - tOff - 2) / 5, 0, 1) : clamp((85 - left) / 6, 0, 1); at[o + FLAP] = t < tOff + 60 ? 0.5 * (1 - clamp((t - tOff - 5) / 5, 0, 1)) : clamp((95 - left) / 12, 0, 1);
    at[o + LOAD] = Gs[i]!; at[o + RATE] = i && i < m - 1 ? (R[i + 1]! - R[i - 1]!) / (2 * DT) : 0;
  }
  return { id, at, time: (m - 1) * DT, off: tOff, on: tOn };
}
/** where it is `t` s in, smooth between the moments kept */
export function when(k: Track, t: number, out: Moment): Moment {
  const n = k.at.length / N, f = clamp(t / DT, 0, n - 1), i = Math.min(n - 2, Math.floor(f)), q = f - i, a = i * N, b = a + N, z = Math.max(0, i - 1) * N, c = Math.min(n - 1, i + 2) * N, d = k.at;
  const curve = (j: number) => { const p0 = d[z + j]!, p1 = d[a + j]!, p2 = d[b + j]!, p3 = d[c + j]!; return p1 + 0.5 * q * (p2 - p0 + q * (2 * p0 - 5 * p1 + 4 * p2 - p3 + q * (3 * (p1 - p2) + p3 - p0))); }, line = (j: number) => d[a + j]! + (d[b + j]! - d[a + j]!) * q;
  out.x = curve(X); out.y = curve(Y); out.z = curve(Z); out.yaw = curve(YAW); out.pitch = curve(PITCH); out.roll = curve(ROLL); out.speed = line(SPEED); out.thrust = line(THRUST); out.burner = line(BURNER); out.gear = line(GEAR); out.flap = line(FLAP); out.g = line(LOAD); out.rate = line(RATE);
  return out;
}

// ---- on the ground: from its stand to the runway, and back ---------------------------------------------------------------------------
/** x, z along the way, and when it's at each: from standing to standing (or, coming in, from rolling off the runway) */
export interface Taxi { x: Float64Array; z: Float64Array; t: Float64Array; yaw: Float64Array; time: number; roll: number }
function taxi(flat: readonly number[], v0: number, v1: number, slide: number, atEnd: boolean, main: number, first: number): Taxi {
  const x: number[] = [], z: number[] = [];
  for (let i = 2; i < flat.length; i += 2) { const ax = flat[i - 2]!, az = flat[i - 1]!, bx = flat[i]!, bz = flat[i + 1]!, d = Math.hypot(bx - ax, bz - az), c = Math.max(1, Math.round(d / 2)); for (let k = 0; k < c; k++) { x.push(ax + (bx - ax) * k / c); z.push(az + (bz - az) * k / c); } }
  x.push(flat[flat.length - 2]!); z.push(flat[flat.length - 1]!); const n = x.length;
  // (a pair stand side by side at the runway's end)
  if (slide) for (let i = 0; i < n; i++) { const k = ease(1 - (atEnd ? n - 1 - i : i) * 2 / 80); x[i]! -= DZ * slide * k; z[i]! += DX * slide * k; }
  const v = new Float64Array(n), t = new Float64Array(n), yaw = new Float64Array(n); let prev = first;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 3), b = Math.min(n - 1, i + 3), y = Math.atan2(x[b]! - x[a]!, z[b]! - z[a]!); yaw[i] = prev += Math.atan2(Math.sin(y - prev), Math.cos(y - prev));
    const c = Math.max(0, i - 6), e = Math.min(n - 1, i + 6), bend = Math.abs(Math.atan2(Math.sin(Math.atan2(x[e]! - x[i]!, z[e]! - z[i]!) - Math.atan2(x[i]! - x[c]!, z[i]! - z[c]!)), Math.cos(Math.atan2(x[e]! - x[i]!, z[e]! - z[i]!) - Math.atan2(x[i]! - x[c]!, z[i]! - z[c]!))));
    v[i] = main * (1 - 0.55 * Math.min(1, i > 5 && i < n - 6 ? bend / 0.5 : 0));
  }
  v[0] = v0; v[n - 1] = v1; for (let i = 1; i < n; i++) v[i] = Math.min(v[i]!, Math.sqrt(v[i - 1]! ** 2 + 4 * 0.7)); for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i]!, Math.sqrt(v[i + 1]! ** 2 + 4 * 0.8));
  v[0] = Math.max(0.3, v[0]!); v[n - 1] = Math.max(0.3, v[n - 1]!); for (let i = 1; i < n; i++) t[i] = t[i - 1]! + 2 * Math.hypot(x[i]! - x[i - 1]!, z[i]! - z[i - 1]!) / (v[i]! + v[i - 1]!);
  return { x: Float64Array.from(x), z: Float64Array.from(z), t, yaw, time: t[n - 1]!, roll: main };
}
/** (their place on the runway: `slide` m to the right of its middle) */
export const taxiOut = (stand: string, yaw: number, heavy: boolean, slide: number): Taxi => taxi(wayOut(stand, "32"), 0, 0, slide, true, heavy ? 8 : 10, yaw);
export const taxiIn = (stand: string, heavy: boolean): Taxi => taxi(wayIn(stand, "32"), heavy ? 9 : 11, 0, 0, false, heavy ? 8 : 10, FIELD.runway.yaw);
export function along(k: Taxi, t: number, out: Moment): Moment {
  let a = 0, b = k.t.length - 1; if (t >= k.time) a = b - 1; else while (b - a > 1) { const c = (a + b) >> 1; if (k.t[c]! <= t) a = c; else b = c; } b = a + 1;
  const span = Math.max(1e-6, k.t[b]! - k.t[a]!), q = clamp((t - k.t[a]!) / span, 0, 1), d = Math.hypot(k.x[b]! - k.x[a]!, k.z[b]! - k.z[a]!);
  out.x = k.x[a]! + (k.x[b]! - k.x[a]!) * q; out.z = k.z[a]! + (k.z[b]! - k.z[a]!) * q; out.y = FIELD.top; out.yaw = k.yaw[a]! + (k.yaw[b]! - k.yaw[a]!) * q; out.pitch = out.roll = out.rate = 0; out.g = 1; out.gear = 1; out.burner = 0;
  out.speed = t <= 0 || t >= k.time ? 0 : d / span; out.flap = 0; out.thrust = 0.09; return out;
}

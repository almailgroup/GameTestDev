/**
 * What goes on round a player, for the others near them (the server passes it on as it is: server/session.mjs `nearby`): the vehicles
 * their game drives and the people it has out, ten times a second. Everything that comes in is checked: a number that isn't one, or a
 * place that's nowhere near, and that one's left out.
 */
import { VEHICLES } from "../../world/traffic/vehicles";
import type { CarTold } from "../../world/traffic/Traffic";

/** the first byte (server/session.mjs NEARBY), and the most there may be; what's in it; a player's state is this long, so these never are */
export const NEARBY = 3, NEARBY_MOST = 6000, ABOUT = { cars: 1, people: 2 } as const;
const HEAD = 19, CAR = 21, WRECK = 8, WALKER = 21, NOT = 40;
/** the places are from the teller's own, in steps of these, m */
const FINE = 32, FINER = 128;

/** Somebody out: `gid` their number, who they are asked for by it. */
export interface PersonTold { gid: number; x: number; y: number; z: number; yaw: number; v: number; clip: number; at: number; stride: number; bits: number }
export const BIT = { down: 1, seat: 2, matched: 4, bag: 8, read: 16, call: 32, cup: 64, ghost: 128 } as const;
export interface About { t: number; x: number; y: number; z: number; cars: CarTold[]; people: PersonTold[] }

const i16 = (v: number): number => Math.max(-32767, Math.min(32767, Math.round(v))), u8 = (v: number): number => Math.max(0, Math.min(255, Math.round(v)));
const TURN = Math.PI * 2, round = (a: number): number => i16((((a / TURN) % 1 + 1.5) % 1 - 0.5) * 65534);

function head(kind: number, clock: number, at: { x: number; y: number; z: number }, size: number): DataView {
  const d = new DataView(new ArrayBuffer(size)); d.setUint8(0, NEARBY); d.setUint8(1, kind); d.setUint32(2, clock >>> 0, true); d.setFloat32(6, at.x, true); d.setFloat32(10, at.y, true); d.setFloat32(14, at.z, true); return d;
}
/** (never as long as a player's state, which is known by its length) */
const done = (d: DataView, size: number): ArrayBuffer => d.buffer.slice(0, size === NOT ? size + 1 : size) as ArrayBuffer;

export function writeCars(clock: number, at: { x: number; y: number; z: number }, cars: readonly CarTold[]): ArrayBuffer {
  const d = head(ABOUT.cars, clock, at, NEARBY_MOST); let o = HEAD, n = 0;
  for (const c of cars) {
    const k = VEHICLES.indexOf(c.kind); if (k < 0 || n === 255 || o + CAR + WRECK > NEARBY_MOST || Math.abs(c.x - at.x) > 1000 || Math.abs(c.z - at.z) > 1000) continue;
    d.setUint32(o, c.uid, true); d.setUint8(o + 4, k); d.setUint8(o + 5, c.variant); d.setInt16(o + 6, i16((c.x - at.x) * FINE), true); d.setInt16(o + 8, i16((c.y - at.y) * FINE), true); d.setInt16(o + 10, i16((c.z - at.z) * FINE), true);
    d.setInt16(o + 12, round(c.yaw), true); d.setInt16(o + 14, i16(c.speed * 100), true); d.setInt16(o + 16, i16(c.slope * 10000), true);
    d.setUint8(o + 18, (c.braking ? 1 : 0) | (c.ind > 1 ? 6 : c.ind > 0 ? 2 : c.ind < 0 ? 4 : 0) | (c.wreck ? 8 : 0) | (c.flash ? 16 : 0)); d.setUint8(o + 19, c.aboard); d.setUint8(o + 20, 0); o += CAR;
    if (c.wreck) { const q = c.wreck; [q.x, q.y, q.z, q.w].forEach((v, i) => d.setInt16(o + i * 2, i16(v * 32767), true)); o += WRECK; }
    n++;
  }
  d.setUint8(18, n); return done(d, o);
}

export function writePeople(clock: number, at: { x: number; y: number; z: number }, people: readonly PersonTold[]): ArrayBuffer {
  const d = head(ABOUT.people, clock, at, NEARBY_MOST); let o = HEAD, n = 0;
  for (const p of people) {
    if (n === 255 || o + WALKER > NEARBY_MOST || Math.abs(p.x - at.x) > 250 || Math.abs(p.z - at.z) > 250) continue;
    d.setUint32(o, p.gid, true); d.setInt16(o + 4, i16((p.x - at.x) * FINER), true); d.setInt16(o + 6, i16((p.y - at.y) * FINER), true); d.setInt16(o + 8, i16((p.z - at.z) * FINER), true); d.setInt16(o + 10, round(p.yaw), true);
    d.setUint8(o + 12, u8(p.v * 30)); d.setUint32(o + 13, p.clip, true); d.setUint16(o + 17, Math.max(0, Math.min(65535, Math.round(p.at * 1000))), true); d.setUint8(o + 19, u8(p.stride * 128)); d.setUint8(o + 20, p.bits); o += WALKER; n++;
  }
  d.setUint8(18, n); return done(d, o);
}

/** What somebody told (as it comes from the server: the kind, who, and the rest); `now`: the session's time, ms. Null: it isn't one. */
export function readAbout(b: ArrayBuffer, now: number): { from: number; about: About } | null {
  const d = new DataView(b); if (d.byteLength < HEAD + 1 || d.byteLength > NEARBY_MOST + 1 || d.getUint8(0) !== NEARBY) return null;
  const from = d.getUint8(1), kind = d.getUint8(2), late = (now >>> 0) - d.getUint32(3, true) | 0, x = d.getFloat32(7, true), y = d.getFloat32(11, true), z = d.getFloat32(15, true), n = d.getUint8(19);
  if (![x, y, z].every(v => Number.isFinite(v) && Math.abs(v) < 150_000) || late < -2000 || late > 10_000) return null;
  const about: About = { t: (now - late) / 1000, x, y, z, cars: [], people: [] }; let o = HEAD + 1;
  if (kind === ABOUT.cars) for (let i = 0; i < n && o + CAR <= d.byteLength; i++) {
    const K = VEHICLES[d.getUint8(o + 4)], variant = d.getUint8(o + 5), bits = d.getUint8(o + 18), has = !!(bits & 8), at = o; o += CAR; if (has) o += WRECK; if (o > d.byteLength) break;
    const g = (i: number): number => d.getInt16(at + i, true), q = has ? [g(CAR), g(CAR + 2), g(CAR + 4), g(CAR + 6)] : null, l = q ? Math.hypot(...q) : 1, uid = d.getUint32(at, true);
    if (!K || variant >= K.variants || l < 1000 && q || uid >= 0xf0000000) continue;
    about.cars.push({ uid, kind: K, variant, x: x + g(6) / FINE, y: y + g(8) / FINE, z: z + g(10) / FINE, yaw: g(12) / 65534 * TURN, speed: Math.max(-5, Math.min(75, g(14) / 100)), slope: Math.max(-1, Math.min(1, g(16) / 10000)), braking: !!(bits & 1), ind: (bits & 6) === 6 ? 2 : bits & 2 ? 1 : bits & 4 ? -1 : 0, flash: !!(bits & 16), aboard: Math.max(1, Math.min(60, d.getUint8(at + 19))), wreck: q ? { x: q[0]! / l, y: q[1]! / l, z: q[2]! / l, w: q[3]! / l } : null });
  }
  else if (kind === ABOUT.people) for (let i = 0; i < n && o + WALKER <= d.byteLength; i++, o += WALKER) {
    const g = (i: number): number => d.getInt16(o + i, true);
    about.people.push({ gid: d.getUint32(o, true), x: x + g(4) / FINER, y: y + g(6) / FINER, z: z + g(8) / FINER, yaw: g(10) / 65534 * TURN, v: d.getUint8(o + 12) / 30, clip: d.getUint32(o + 13, true), at: d.getUint16(o + 17, true) / 1000, stride: Math.max(0.4, Math.min(1.6, d.getUint8(o + 19) / 128)), bits: d.getUint8(o + 20) });
  }
  else return null;
  return { from, about };
}

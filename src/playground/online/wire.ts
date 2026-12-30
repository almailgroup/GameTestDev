/**
 * What the game and the session server (server/) say to each other. Where somebody is goes as 40 bytes, 15 times a second;
 * everything else (who's in, what they wear, pings) as JSON. The server only reads the place out of the 40.
 */
export const VERSION = 1, STATE = 40, SNAPSHOT = 2, TURNS = 15;
/** on foot; at the wheel; somewhere they aren't seen, though where is known; flying; at a boat's helm */
export const MODE = { foot: 0, car: 1, away: 2, plane: 3, boat: 4 } as const;
export const LAMP = { brake: 1, head: 2, reverse: 4, flash: 8, left: 16, right: 32, horn: 64 } as const;
/** … and what a plane's or a boat's bits say: its engines run, its landing lights are on, it's on the ground, its cannon fires */
export const AIR = { running: 1, lights: 2, ground: 4, gun: 8 } as const;
/** what of a plane goes where a car says how it's steered and painted: how far its gear is down and its burner lit (or its flaps out), sixteenths of each */
export const pair = (a: number, b: number): number => (Math.round(Math.max(0, Math.min(1, a)) * 15) << 4) | Math.round(Math.max(0, Math.min(1, b)) * 15);
export const unpair = (v: number): [number, number] => [(v >> 4) / 15, (v & 15) / 15];
/** a plane's speed is sent to 4 cm/s, not 1: they go faster than the numbers did */
const fine = (mode: number): number => (mode === MODE.plane ? 25 : 100);

export interface Told {
  mode: number; lamps: number;
  /** the road wheels, −1 … 1, + left; which of its kind's paints */
  steer: number; variant: number;
  x: number; y: number; z: number;
  q: [number, number, number, number];
  /** m/s */
  v: [number, number, number];
  /** how far through the clip, s */
  at: number;
  /** the clip's name, or the car's, by its number (`nameHash`) */
  what: number;
  /** the sender's own clock, ms */
  clock: number;
}
/** a name as a number (FNV-1a): both ends have the same clips and cars, so the names needn't be sent */
export function nameHash(s: string): number { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); return h >>> 0; }
const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, Math.round(Number.isFinite(v) ? v : 0)));

export function write(s: Told, b = new ArrayBuffer(STATE)): ArrayBuffer {
  const d = new DataView(b);
  d.setUint8(0, s.mode); d.setUint8(1, s.lamps); d.setInt8(2, clamp(s.steer * 127, 127)); d.setUint8(3, s.variant & 255);
  d.setFloat32(4, s.x, true); d.setFloat32(8, s.y, true); d.setFloat32(12, s.z, true);
  s.q.forEach((c, i) => d.setInt16(16 + i * 2, clamp(c * 32767, 32767), true)); s.v.forEach((c, i) => d.setInt16(24 + i * 2, clamp(c * fine(s.mode), 32767), true));
  d.setUint16(30, Math.max(0, Math.min(65535, Math.round((s.at || 0) * 1000))), true); d.setUint32(32, s.what >>> 0, true); d.setUint32(36, s.clock >>> 0, true);
  return b;
}
export function read(d: DataView, o = 0): Told {
  const f = (i: number) => d.getInt16(o + i, true), per = fine(d.getUint8(o)), q: Told["q"] = [f(16), f(18), f(20), f(22)], n = Math.hypot(...q);
  return { mode: d.getUint8(o), lamps: d.getUint8(o + 1), steer: d.getInt8(o + 2) / 127, variant: d.getUint8(o + 3), x: d.getFloat32(o + 4, true), y: d.getFloat32(o + 8, true), z: d.getFloat32(o + 12, true),
    q: n > 0 ? [q[0] / n, q[1] / n, q[2] / n, q[3] / n] : [0, 0, 0, 1], v: [f(24) / per, f(26) / per, f(28) / per], at: d.getUint16(o + 30, true) / 1000, what: d.getUint32(o + 32, true), clock: d.getUint32(o + 36, true) };
}
/** everybody a message from the server tells of: `each(id, state)` */
export function snapshot(b: ArrayBuffer, each: (id: number, s: Told) => void): void {
  const d = new DataView(b); if (d.byteLength < 2 || d.getUint8(0) !== SNAPSHOT) return;
  for (let i = 0, o = 2; i < d.getUint8(1) && o + 1 + STATE <= d.byteLength; i++, o += 1 + STATE) each(d.getUint8(o), read(d, o + 1));
}

import type { FootMap } from "../../../playground/crowd/footmap";
import type { Spot, You } from "../world";
import type { Extra, Extras } from "./extras";
import type { Things } from "./things";

/**
 * A get-together that's on, near enough to see: a few of the crowd at it (round a fire, before a
 * stage, about the stalls), and what it's held round. It's put on open ground by the place it's at;
 * where there's none, only the people come. One of them is brought, or replaced, at a time.
 */
interface Place { x: number; z: number; face: number; sit?: boolean }
interface Set { things: [what: string, x: number, z: number, yaw: number][]; room: number; people: (i: number) => { x: number; z: number; to: [number, number]; sit?: boolean } }

const ring = (r: number, n: number, off = 0) => (i: number) => { const a = off + (i % n) / n * Math.PI * 2, k = r + (i % 3) * 0.25 + Math.floor(i / n) * 1.3; return { x: Math.sin(a) * k, z: Math.cos(a) * k, to: [0, 0] as [number, number] }; };
/** in rows before something at the back, a little out of line, as people are */
const rows = (z0: number, across: number, step = 1.25) => (i: number) => { const r = Math.floor(i / across), k = i % across; return { x: (k - (across - 1) / 2) * step + ((i * 37) % 10 - 5) * 0.05 + (r % 2) * 0.4, z: z0 + r * 1.3 + ((i * 53) % 10) * 0.04, to: [((i * 29) % 7 - 3) * 0.5, -9] as [number, number] }; };
const CHAIRS: [number, number][] = [[2.1, 0.4], [1.5, 1.7], [-2.1, 0.4], [-1.5, 1.7]];

export function setOut(kind: string, night: boolean): Set {
  const seats = CHAIRS.map(([x, z]): [string, number, number, number] => ["chair", x, z, Math.atan2(-x, -z)]);
  const round = ring(2.7, 9, 2.4), camp = (i: number) => (i < 4 ? { x: CHAIRS[i]![0], z: CHAIRS[i]![1], to: [0, 0] as [number, number], sit: true } : round(i - 4));
  switch (kind) {
    case "camp": return { room: 6, people: camp, things: [["tent", 0, -8.5, 0], ["fire-lit", 0, 0, 0], ["rug", 0, -2.7, 0], ...seats, ...(night ? [["lights-on", 0, -1, 0] as [string, number, number, number]] : [])] };
    case "diwaniya": return { room: 4, people: camp, things: [["rug", 0, -2.2, 0], ...seats, ...(night ? [["lights-on", 0, 0, 0] as [string, number, number, number]] : [])] };
    case "concert": return { room: 7, people: rows(-3.6, 6), things: [["stage", 0, -8.5, 0]] };
    case "cinema": case "match": return { room: 5, people: rows(-2.6, 5), things: [["screen", 0, -7, 0]] };
    case "market": {
      const at: [number, number, number][] = [[-5, -4, 0], [0, -5, 0], [5, -4, 0], [-5, 4.5, Math.PI], [5, 4.5, Math.PI]];
      return { room: 7, things: [...at.map(([x, z, yaw]): [string, number, number, number] => ["stall", x, z, yaw]), ...(night ? [["lamps", 0, 0, 0] as [string, number, number, number]] : [])],
        people: i => { const [x, z, yaw] = at[i % at.length]!, s = Math.cos(yaw), k = i % 2 ? 0.75 : -0.6; return i % 5 === 4 ? { x: (i % 3 - 1) * 1.5, z: 0.6, to: [0, 5] } : { x: x + k, z: z + s * (2.1 + (i % 3) * 0.55), to: [x, z] }; } };
    }
    default: return { room: 3, people: ring(1.5, 7), things: [] };
  }
}

export class Gather {
  private readonly on: { key: string; x: number; z: number; yaw: number; things: string[]; who: { at: Place; e: Extra | null; wait: number }[]; music: boolean; home: boolean }[] = [];

  constructor(private readonly o: {
    extras: Extras | null; things: Things; foot: Pick<FootMap, "gap">; you: () => You; night: () => boolean;
    /** how far a place is off the streets (0: on one), and is it level and dry about there? */
    open: (at: Spot, r: number) => boolean;
    /** the most people that may be borrowed for one */
    most: number;
    /** a band's playing: how near you are to it, 0 … 1 */
    band: (near: number) => void;
  }) {}

  set(key: string, at: Spot | null, w: { people: number; kind: string } = { people: 0, kind: "" }): void {
    const i = this.on.findIndex(g => g.key === key);
    if (!at) {
      if (i < 0) return;
      const g = this.on[i]!;
      this.on.splice(i, 1);
      for (const t of g.things) this.o.things.hide(t);
      for (const p of g.who) p.e?.leave();
      if (g.music) this.o.band(0);
      return;
    }
    if (i >= 0) return;
    const set = setOut(w.kind, this.o.night()), you = this.o.you(), spot = this.clear(at, set.room);
    const c = spot ?? at, yaw = Math.atan2(you.x - c.x, you.z - c.z), s = Math.sin(yaw), k = Math.cos(yaw), things: string[] = [];
    if (spot) set.things.forEach(([what, x, z, t], n) => { const id = `${key}:${n}`; things.push(id); this.o.things.show(id, what, { x: c.x + x * k + z * s, z: c.z - x * s + z * k, yaw: yaw + t }); });
    const who = Array.from({ length: Math.min(w.people, this.o.most) }, (_, n) => {
      const p = set.people(n), x = c.x + p.x * k + p.z * s, z = c.z - p.x * s + p.z * k, tx = c.x + p.to[0] * k + p.to[1] * s, tz = c.z - p.to[0] * s + p.to[1] * k;
      return { at: { x, z, face: Math.atan2(tx - x, tz - z), sit: p.sit && !!spot }, e: null, wait: 0 };
    });
    this.on.push({ key, x: c.x, z: c.z, yaw, things, who, music: w.kind === "concert", home: w.kind === "camp" || w.kind === "diwaniya" });
  }

  /** where it is, really (a hall's own door may have no room before it) */
  at(key: string): Spot | null { return this.on.find(g => g.key === key) ?? null; }

  /** open ground with that much room, as near by as there is */
  private clear(at: Spot, r: number): Spot | null {
    for (const d of [0, 8, 16, 26, 38]) for (let k = 0; k < (d ? 10 : 1); k++) {
      const a = k / 10 * Math.PI * 2 + d, x = at.x + Math.sin(a) * d, z = at.z + Math.cos(a) * d;
      if (this.o.open({ x, z }, r)) return { x, z };
    }
    return null;
  }

  /** A few times a second. */
  tick(dt: number): void {
    const you = this.o.you();
    for (const g of this.on) {
      const d = Math.hypot(you.x - g.x, you.z - g.z);
      if (g.music) this.o.band(Math.max(0, 1 - d / 90) ** 2);
      // (people keep no nearer company than this with somebody nobody's near enough to see)
      if (d > 135) continue;
      let brought = false;
      for (const p of g.who) {
        if (p.e && !p.e.here) { p.e = null; p.wait = 6; }
        if (p.e || brought || (p.wait -= dt) > 0) continue;
        // (nobody appears before your eyes, or in a wall)
        if (Math.hypot(p.at.x - you.x, p.at.z - you.z) < 5 || this.o.foot.gap(p.at.x, p.at.z) < (p.at.sit ? 0 : 0.28)) { p.wait = 4; continue; }
        brought = true;
        p.e = this.o.extras?.come(p.at, p.at.face, { as: g.home ? "homes" : "corniche" }) ?? null;
        if (!p.e) p.wait = 3; else if (p.at.sit) p.e.sit(p.at.face); else p.e.w.fidget = 1 / 9;
      }
    }
  }
}

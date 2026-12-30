/**
 * Playing online: the planes, jets and boats the others have, where they have them, and what they let go. Where somebody's flying or
 * sailing comes with where he is (online/wire.ts); what he's left standing somewhere, he says every few seconds. The air force keeps the
 * session's time (AirForce.ts), and one player's airport is everybody's: whoever's near it goes on from what he tells (`lead`), and
 * another takes over if he's gone.
 */
import * as THREE from "three";
import type { Mate, OnlineSession } from "../../playground/online/session";
import type { HelmOf } from "../../playground/online/others";
import { AIR, MODE, nameHash, pair, unpair, type Told } from "../../playground/online/wire";
import type { Fly } from "../../playground/fly/Fly";
import type { Boats } from "../../playground/sea/Boats";
import type { AirForce } from "./military/AirForce";
import type { Firing } from "./military/Firing";
import { armOf, type P3 } from "./military/ordnance";
import { TARGETS } from "./military/range";
import { LOADS, SORTIES, STANDING } from "./military/program";
import type { WeaponId } from "./military/types";
import { paintIndex, PAINTS } from "./airfield/fleet";
import type { Packed, Plane } from "./airfield/ops";
import type { Planes } from "./airfield/Planes";

export interface SharedNeeds {
  session: Pick<OnlineSession, "together" | "clock" | "id" | "mates" | "do">;
  airForce: Pick<AirForce, "crafts" | "yours" | "lend" | "unlend" | "time_"> | null;
  planes: Pick<Planes, "ops" | "guests" | "running"> | null;
  firing: Pick<Firing, "theirs" | "gun" | "tell" | "bursting"> | null;
  fly: () => Pick<Fly, "aboard" | "at" | "jet" | "velocity"> | null;
  boats: () => Pick<Boats, "aboard" | "all" | "lend" | "unlend" | "out" | "deckOf"> | null;
  now?: () => number;
}
/** what a player has out: jets [which, 0 flown 1 standing 2 gone for now, x, y, z, yaw]; airliners [the airport's number, its stand or -1, paint, 0 or 1, x, y, z, yaw]; boats [berth, x, z, up, yaw] */
interface Has { j: number[][]; p: number[][]; b: [string, number, number, number, number][] }
/** s between tellings of what one has out; ms the one who leads may be silent; how far off the airport's told, and what's let go is seen, m; a message's most, characters */
const OWN = 2.5, SILENT = 4000, LISTEN = 2500, FIELD = 45000, SEEN = 25000, MOST = 1100, EACH = 8, WORLD = 150000;
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v), r2 = (v: number) => Math.round(v * 100) / 100;
const nums = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every(q => num(q) && Math.abs(q) < WORLD);
const point = (v: unknown, most: number): P3 | null => (nums(v, 3) && Math.hypot(...v) < most ? { x: v[0]!, y: v[1]!, z: v[2]! } : null);
const Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, "YXZ"), CARRIED = new Set<string>(Object.values(LOADS).flat().filter(Boolean) as string[]);
const level = (yaw: number): [number, number, number, number] => [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], still: [number, number, number] = [0, 0, 0];

export class SharedCraft {
  private readonly has = new Map<Mate, Has>(); private readonly jets = new Map<number, number>(); private readonly paints = new Map<number, number>(); private berths: Map<number, string> | null = null;
  private lentJ = new Set<number>(); private lentB = new Set<string>(); private readonly guests = new Map<string, Plane>();
  private wait = 0; private key = ""; private on = false; private lead: { id: number; t: number } | null = null; private listen = 0; private seen = -1e9; private beat = 0; private turn = 0;
  private readonly now: () => number;
  constructor(private readonly o: SharedNeeds) {
    this.now = o.now ?? (() => performance.now());
    for (let n = 1; n <= SORTIES.reduce((k, s) => k + s.stands.length, 0) + STANDING.length; n++) this.jets.set(nameHash(`jet ${n}`), n);
    PAINTS.forEach((_, i) => this.paints.set(nameHash(`plane ${i}`), i));
    if (o.firing) o.firing.tell = w => { const v = (p: P3) => [r2(p.x), r2(p.y), r2(p.z)]; o.session.do({ k: "drop", w: w.w, at: v(w.at), v: v(w.v), to: [w.to.x, w.to.y, w.to.z].map(q => Math.round(q * 1e5) / 1e5), aim: w.aim }, SEEN); };
  }

  /** What you're in, as the others see it (null: neither a plane nor a boat). */
  mine(): { x: number; y: number; z: number; as: Partial<Told> | null } | null {
    const f = this.o.fly(), b = this.o.boats();
    if (f?.aboard) {
      const j = f.jet, { x, y, z } = f.at, v = f.velocity, go: Told["v"] = [v.x, v.y, v.z];
      if (j) {
        const c = this.o.airForce?.crafts.find(q => q.stage === "yours"); if (!c) return { x, y, z, as: null };
        return { x, y, z, as: { mode: MODE.plane, what: nameHash(`jet ${c.n}`), q: j.rot.toArray() as Told["q"], v: go, steer: j.running ? j.thrust : 0, variant: pair(j.gear, j.burner), at: Math.max(0, Math.min(60, j.g + 20)), lamps: (j.running ? AIR.running : 0) | (j.lights ? AIR.lights : 0) | (j.onGround ? AIR.ground : 0) | (this.o.firing?.bursting ? AIR.gun : 0) } };
      }
      const p = this.o.planes?.ops?.yours?.plane; if (!p || p.stage !== "yours") return { x, y, z, as: null };
      return { x: p.x, y: p.y, z: p.z, as: { mode: MODE.plane, what: nameHash(`plane ${paintIndex(p.type, p.airline)}`), q: Q.setFromEuler(E.set(-p.pitch, p.yaw, p.roll, "YXZ")).toArray() as Told["q"], v: go, steer: p.thrust, variant: pair(p.gear, p.flaps), at: 0, lamps: (p.beacon ? AIR.running : 0) | (p.landing ? AIR.lights : 0) | (this.o.planes!.ops!.onGround(p) ? AIR.ground : 0) } };
    }
    if (b?.aboard) { const m = b.out.find(q => q.mine), at = m && b.all.find(q => q.berth.id === m.id)?.at; if (m && at) return { x: at.x, y: at.y, z: at.z, as: { mode: MODE.boat, what: nameHash(`boat ${m.id}`), q: m.rot.toArray() as Told["q"], v: m.vel.toArray() as Told["v"], steer: m.steer, variant: 0, at: Math.max(0, m.up + 20), lamps: 0 } }; }
    return null;
  }

  /** the boat a mate's at the helm of, where it's drawn */
  helmOf(m: Mate): ReturnType<HelmOf> {
    const t = m.track.last, id = t?.mode === MODE.boat ? this.berths?.get(t.what) : undefined, b = id && this.lentB.has(id) ? this.o.boats()?.deckOf(id) : null; if (!b?.lent || !b.draw) return null;
    const l = b.lent; return { spec: b.spec, shape: b.draw.shape, at: b.at, rot: b.rot, steer: l.steer, ahead: Math.hypot(l.v[0], l.v[2]), lent: l };
  }

  /** what you have out, said now and then, and as soon as it changes */
  private tell(dt: number): void {
    const { airForce, planes, session } = this.o, y = planes?.ops?.yours, p = y?.plane, has: Has = {
      j: (airForce?.yours ?? []).slice(0, EACH).map(c => (c.stage === "stand" ? [c.n, 1, r2(c.at.x), r2(c.at.y), r2(c.at.z), r2(c.at.yaw)] : [c.n, c.stage === "yours" ? 0 : 2, 0, 0, 0, 0])),
      p: y && p && p.stage === "yours" ? [[p.id, y.atStand ? p.stand : -1, paintIndex(p.type, p.airline), y.flown ? 0 : 1, ...(y.flown ? [0, 0, 0, 0] : [r2(p.x), r2(p.y), r2(p.z), r2(p.yaw)])]] : [],
      b: (this.o.boats()?.out ?? []).slice(0, EACH).map(b => [b.id, ...(b.mine ? [0, 0, 0, 0] : [Math.round(b.x * 10) / 10, Math.round(b.z * 10) / 10, Math.round(b.up * 10) / 10, r2(Math.atan2(2 * (b.rot.x * b.rot.z + b.rot.w * b.rot.y), 1 - 2 * (b.rot.x ** 2 + b.rot.y ** 2)))])] as Has["b"][number]),
    };
    // (which, and how: a boat that swings at its anchor isn't news)
    const key = JSON.stringify([has.j.map(q => q.slice(0, 2)), has.p.map(q => q.slice(0, 4)), has.b.map(q => [q[0], q[1] === 0])]), any = has.j.length + has.p.length + has.b.length > 0;
    if ((this.wait -= dt) > 0 && key === this.key) return; if (key !== this.key || any) session.do({ k: "own", ...has }); this.key = key; this.wait = OWN;
  }

  /** Somebody's told of something: true if it was for here. */
  told(w: Record<string, unknown>, at: number, from: Mate | null): boolean {
    if (w.k === "own" && from) {
      const rows = (v: unknown, n: number): number[][] => (Array.isArray(v) ? v.slice(0, EACH).filter(q => nums(q, n)) : []);
      this.has.set(from, { j: rows(w.j, 6), p: rows(w.p, 8).filter(q => PAINTS[q[2]!]), b: (Array.isArray(w.b) ? w.b.slice(0, EACH) : []).filter((q): q is Has["b"][number] => Array.isArray(q) && typeof q[0] === "string" && nums(q.slice(1), 4)) }); return true;
    }
    if (w.k === "drop") {
      const p = point(w.at, WORLD), v = point(w.v, 1200), to = point(w.to, 1.1), arm = typeof w.w === "string" && CARRIED.has(w.w) ? armOf(w.w as WeaponId) : null;
      if (p && v && to && Math.hypot(to.x, to.y, to.z) > 0.9 && (arm === "bomb" || arm === "missile")) this.o.firing?.theirs({ arm, w: w.w as WeaponId, at: p, v, to, aim: typeof w.aim === "string" && TARGETS.some(t => t.id === w.aim) ? w.aim : null }); return true;
    }
    if (w.k === "ops" && from) { this.airport(w as Partial<Packed>, at, from.id); return true; }
    return false;
  }

  // ---- the airport ----------------------------------------------------------------------------------------------------------------
  private airport(w: Partial<Packed>, at: number, id: number): void {
    const { planes, session } = this.o, ops = planes?.ops, now = this.now(), l = this.lead; if (!ops || !planes.running) return;
    if (ops.leads && this.listen <= now ? id > session.id : l && l.id < id && now - l.t < SILENT) return;
    this.lead = { id, t: now }; ops.leads = false; ops.told(w, Math.max(0, Math.min(3, (session.clock - at) / 1000)));
  }
  private keep(dt: number): void {
    const { planes, session } = this.o, ops = planes?.ops, now = this.now(); if (!ops || !planes.running) { this.seen = -1e9; this.lead = null; return; }
    // (just come, or back from another tab: a moment's listening, before it's thought that nobody says how it is)
    if (now - this.seen > 3000) { this.listen = now + LISTEN; this.lead = null; ops.leads = false; } this.seen = now;
    if (!session.mates.size) { ops.leads = true; this.lead = null; return; }
    if (now < this.listen) return; if (!ops.leads && (!this.lead || now - this.lead.t > SILENT)) { ops.leads = true; this.lead = null; this.beat = 0; this.turn = 0; } if (!ops.leads || (this.beat -= dt) > 0) return;
    this.beat = 1; const all = this.turn++ % 3 === 0, w = ops.pack(all); if (all) session.do({ k: "ops", all: w.all, clock: w.clock }, FIELD);
    for (const k of ["move", "stand"] as const) { let some: number[][] = [], n = 0; const go = (): void => { if (some.length) session.do({ k: "ops", [k]: some }, FIELD); some = []; n = 0; }; for (const r of w[k]) { const size = JSON.stringify(r).length + 1; if (n + size > MOST) go(); some.push(r); n += size; } go(); }
  }

  // ---- each frame -----------------------------------------------------------------------------------------------------------------
  /** `dt`: real seconds. Before any of them's moved or drawn. */
  update(dt: number): void {
    const { session, airForce, planes, firing } = this.o, boats = this.o.boats(); if (!session.together) { if (this.on) this.leave(); return; }
    if (!this.on) { this.on = true; this.key = ""; this.wait = 0; if (airForce) airForce.time_ = () => session.clock / 1000; }
    this.tell(dt); const now = this.now(), J = new Set<number>(), B = new Set<string>(), P = new Set<string>(), ops = planes?.ops; ops?.held.clear();
    for (const m of this.has.keys()) if (session.mates.get(m.id) !== m) this.has.delete(m);
    if (boats && !this.berths) this.berths = new Map(boats.all.map(b => [nameHash(`boat ${b.berth.id}`), b.berth.id]));
    for (const m of session.mates.values()) {
      const t = m.track.at(now), h = this.has.get(m); let flies = 0, sails = "", air = false;
      if (t?.mode === MODE.plane) {
        const n = this.jets.get(t.what), i = this.paints.get(t.what), [gear, more] = unpair(t.variant), run = !!(t.lamps & AIR.running), ground = !!(t.lamps & AIR.ground);
        if (n && airForce && !J.has(n)) {
          flies = n; J.add(n); airForce.lend(n, { flown: true, x: t.x, y: t.y, z: t.z, q: t.q, v: t.v, thrust: Math.max(0, t.steer), burner: more, gear, g: t.at - 20, running: run, ground }, dt);
          const c = airForce.crafts.find(q => q.n === n); if (c && t.lamps & AIR.gun && !ground) firing?.gun(m.id, c.id, t, Q.set(...t.q), { x: t.v[0], y: t.v[1], z: t.v[2] }, dt);
        } else if (i !== undefined && planes) { air = true; this.guest(`${m.id}`, i, P, dt, { x: t.x, y: t.y, z: t.z, q: t.q, v: t.v, thrust: Math.max(0, t.steer), gear, flaps: more, run, lights: !!(t.lamps & AIR.lights), ground }); }
      } else if (t?.mode === MODE.boat) { const id = this.berths?.get(t.what); if (id && !B.has(id)) { sails = id; B.add(id); boats!.lend(id, { helm: true, x: t.x, z: t.z, up: Math.max(-3, Math.min(3, t.at - 20)), q: t.q, v: t.v, steer: t.steer, turned: 0 }); } }
      if (!h) continue;
      for (const [n, st, x, y, z, yaw] of h.j as [number, number, number, number, number, number][]) if (n !== flies && !J.has(n)) { J.add(n); if (st === 1) airForce?.lend(n, { flown: false, x, y, z, q: level(yaw), v: still, thrust: 0, burner: 0, gear: 1, g: 1, running: false, ground: true }, dt); else if (st === 2) airForce?.lend(n, null); }
      for (const [id, stand, i, st, x, y, z, yaw] of h.p as [number, number, number, number, number, number, number, number][]) { ops?.lost(id); if (stand >= 0) ops?.held.add(stand); if (st === 1 && !air && planes) this.guest(`${m.id} left`, i, P, dt, { x, y, z, q: level(yaw), v: still, thrust: 0, gear: 1, flaps: 0, run: false, lights: false, ground: true }); }
      for (const [id, x, z, up, yaw] of h.b) if (id !== sails && !B.has(id) && (x || z)) { B.add(id); boats?.lend(id, { helm: false, x, z, up, q: level(yaw), v: still, steer: 0, turned: 0 }); }
    }
    for (const n of this.lentJ) if (!J.has(n)) airForce?.unlend(n); this.lentJ = J;
    for (const id of this.lentB) if (!B.has(id)) boats?.unlend(id); this.lentB = B;
    for (const k of this.guests.keys()) if (!P.has(k)) this.guests.delete(k);
    if (planes && (planes.guests.length || this.guests.size)) planes.guests.splice(0, Infinity, ...this.guests.values());
    this.keep(dt);
  }
  private id = 1_000_000;
  /** somebody else's airliner, as it's drawn with the airport's own */
  private guest(key: string, paint: number, on: Set<string>, dt: number, s: { x: number; y: number; z: number; q: Told["q"]; v: Told["v"]; thrust: number; gear: number; flaps: number; run: boolean; lights: boolean; ground: boolean }): void {
    const [type, airline] = PAINTS[paint]!; let p = this.guests.get(key); if (!p || p.type !== type || p.airline !== airline) this.guests.set(key, p = { id: ++this.id, airline, type, stage: "yours", stand: -1, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, speed: 0, gear: 1, flaps: 0, thrust: 0, brake: 0, elevator: 0, rudder: 0, beacon: false, strobe: false, landing: false, touched: 1e3 });
    on.add(key); E.setFromQuaternion(Q.set(...s.q), "YXZ"); const speed = Math.hypot(...s.v), up = p.stage === "climb";
    p.x = s.x; p.y = s.y; p.z = s.z; p.pitch = -E.x; p.yaw = E.y; p.roll = E.z; p.speed = speed; p.gear = s.gear; p.flaps = s.flaps; p.thrust = s.thrust; p.beacon = s.run; p.strobe = s.run && (!s.ground || speed > 25); p.landing = s.lights;
    p.touched = up && s.ground ? 0 : p.touched + dt; p.stage = !s.ground ? "climb" : s.run ? "out" : "yours";
  }
  /** whoever a taxiing airliner should stop for, the others with you */
  about(bodies: readonly { x: number; z: number }[]): readonly { x: number; z: number }[] {
    if (!this.on || !this.o.session.mates.size) return bodies; const more = [...bodies]; for (const m of this.o.session.mates.values()) { const t = m.track.last; if (t && !(t.mode === MODE.plane && !(t.lamps & AIR.ground))) more.push(t); } return more;
  }
  /** Out of the session: it's all as you alone have it again. */
  private leave(): void {
    this.on = false; const { airForce, planes } = this.o; for (const n of this.lentJ) airForce?.unlend(n); for (const id of this.lentB) this.o.boats()?.unlend(id); this.lentJ.clear(); this.lentB.clear(); this.guests.clear(); this.has.clear();
    if (planes) { planes.guests.length = 0; if (planes.ops) { planes.ops.leads = true; planes.ops.held.clear(); } } if (airForce) airForce.time_ = null; this.lead = null; this.seen = -1e9;
  }
}

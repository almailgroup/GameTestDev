/**
 * A terminal's people in the game: who's there and what they do (folk.ts), on the page; their ways found by the
 * terminal's own worker; drawn by Bodies.ts, with what they've got with them (luggage.ts). Only those in halls that
 * can be seen, before the camera, and not too far off, are drawn; the rest only live.
 */
import * as THREE from "three";
import type { CharacterAssets } from "../../../engine/character/assets";
import type { V3 } from "../../../engine/physics/PhysicsWorld";
import { Bodies, HALL } from "./Bodies";
import { looksOf } from "./cast";
import type { Hall } from "./draft";
import { boardsNames, Folk, type Soul } from "./folk";
import { G, MID, toLocal, toWorld, TURN } from "./frame";
import { caseColour, CUP, Luggage, packColour } from "./luggage";
import type { BodyParams } from "../../../engine/character/params";
import { HANDLES, wayOf } from "./pose";
import { Solids } from "./solid";
import { SITE } from "./sites";
import { HallSound } from "./sound";
import type { PhysicsWorld } from "../../../engine/physics/PhysicsWorld";
import type { Dweller, Terminal } from "./Terminal";

const V = new THREE.Vector3(), PV = new THREE.Matrix4(), HAND = new THREE.Vector3(), LIES = new THREE.Quaternion(), LEAN = new THREE.Euler();
const near2 = (a: readonly [number, number], b: readonly [number, number]): number => a[1] - b[1];
interface Kept { cx: number; cz: number; cyaw: number; tilt: number; case_: THREE.Color; pack: THREE.Color; seen: boolean; walk: boolean }

export class People implements Dweller {
  readonly folk: Folk;
  readonly bodies: Bodies;
  readonly bags: Luggage;
  private readonly kept: Kept[];
  private readonly near: [number, number][] = [];
  private readonly frustum = new THREE.Frustum();
  private making: Generator<boolean, void, void> | null;
  private t = 0; private fine = 0; private filled = false; private made = false;
  private readonly sphere = new THREE.Sphere(new THREE.Vector3(), 1.15);
  private readonly solids: Solids | null; private live = false; private readonly me = { u: 0, v: 0, y: 0 };
  private hum: HallSound | null = null; private heardFor = 0; private readonly ear = { u: 0, v: 0, y: 0 };
  private camera: THREE.Camera | null = null; private halls: ReadonlySet<Hall> = new Set();
  private readonly small = new Map<number, THREE.Vector3>();
  readonly stats = { drawn: 0, simMs: 0, drawMs: 0, makeMaxMs: 0 };

  constructor(private readonly terminal: Terminal, private readonly o: { assets: CharacterAssets; mobile: boolean; hour(): number; /** where you're sat, if you are */ perch?(): { x: number; y: number; z: number } | null; prays?(): boolean; sound?(): { ctx: AudioContext; out: AudioNode } | null; physics?: PhysicsWorld; compile?: (o: THREE.Object3D) => Promise<unknown> }) {
    const d = terminal.data!;
    this.folk = new Folk(d, { max: o.mobile ? 160 : 340, seed: 77, ways: { ask: (level, a, b, taste, then) => terminal.way(level, a, b, taste, then) }, flights: terminal.flights, hour: o.hour, seen: (u, v, y) => this.sees(u, v, y), ...(o.prays ? { prays: o.prays } : {}) });
    this.bodies = new Bodies(o.assets, { mobile: o.mobile });
    this.solids = o.physics ? new Solids(o.physics) : null;
    this.bags = new Luggage(boardsNames, { case: 200, lying: 90, pack: 120, trolley: 30, phone: 80, board: 24, cart: 8, tray: 80, cup: 90, saucer: 40, dark: 400 });
    this.kept = this.folk.souls.map(p => ({ cx: 0, cz: 0, cyaw: 0, tilt: 0, case_: caseColour(p.seed), pack: packColour(p.seed), seen: false, walk: false }));
    const dressed: BodyParams[] = []; this.making = this.bodies.make(k => looksOf(this.folk.souls[k]!, dressed), this.folk.souls.map(p => p.child));
    terminal.group.add(this.bodies.group, this.bags.group);
  }

  /** seats within `r` nobody has, for you to sit on */
  seats(x: number, y: number, z: number, r: number): { kind: string; x: number; y: number; z: number; yaw: number }[] {
    if (!this.live || !this.filled) return []; const p = toLocal(x, z);
    return this.folk.spare(p[0], p[1], y, r).map(a => { const w = toWorld(a.u, a.v); return { kind: a.kind, x: w[0], y: a.y, z: w[1], yaw: a.yaw + TURN }; });
  }
  /** is that place before the camera, in a hall that's drawn, and near enough to be noticed? */
  private sees(u: number, v: number, y: number): boolean {
    const c = this.camera; if (!c) return false;
    const w = toWorld(u, v); if (Math.hypot(w[0] - c.position.x, w[1] - c.position.z) > 75) return false;
    return this.frustum.containsPoint(V.set(w[0], y + 1, w[1]));
  }
  update(dt: number, now: { at: V3; camera: THREE.Camera; night: number; halls: ReadonlySet<Hall>; inside: Hall | null }): void {
    const t0 = performance.now(); this.camera = now.camera; this.halls = now.halls;
    this.bodies.clock = this.t; if (this.making && this.o.assets.people) {
      // (a slice a frame, so that whoever comes straight here finds them about soon; no longer when it's the tailor they wait for)
      for (let r; ;) { r = this.making.next(); if (r.done) { this.making = null; break; } if (r.value || performance.now() - t0 > 2.5) break; }
      if (this.bodies.ready && !this.made) { this.made = true; void this.o.compile?.(this.bodies.group).catch(() => {}); }
      this.stats.makeMaxMs = Math.max(this.stats.makeMaxMs, performance.now() - t0);
    }
    this.frustum.setFromProjectionMatrix(PV.multiplyMatrices(now.camera.projectionMatrix, now.camera.matrixWorldInverse));
    // (they live from the moment you could come upon them; from far off nobody's worked out)
    const p = toLocal(now.at.x, now.at.z), live = this.terminal.off < (this.o.mobile ? 90 : 160);
    this.live = live; if (!live) { this.bodies.group.visible = this.bags.group.visible = false; return; }
    if (!this.filled) { this.filled = true; this.folk.fill(); this.terminal.stats.slow.push(`fill ${(performance.now() - t0).toFixed(0)}`); }
    Object.assign(this.me, { u: p[0], v: p[1], y: now.at.y });
    const sat = this.o.perch?.() ?? null, q = sat && toLocal(sat.x, sat.z); this.folk.have(sat && q && { u: q[0], v: q[1], y: sat.y });
    this.t += dt; this.folk.tick(dt, { u: p[0], v: p[1], y: now.at.y }); this.stats.simMs += (performance.now() - t0 - this.stats.simMs) * 0.05;
    this.light(now.night); this.listen(dt, p, now.at.y, !!now.inside);
    const t1 = performance.now(); if (this.bodies.ready) this.draw(dt, now); this.stats.drawMs += (performance.now() - t1 - this.stats.drawMs) * 0.05;
  }
  fixedStep(dt: number): void { if (this.live && this.filled) this.solids?.step(dt, this.folk.souls, this.me.u, this.me.v, this.me.y); }
  /** the hall's sounds: as much of its murmur as there are people about you */
  private listen(dt: number, p: readonly [number, number], y: number, inside: boolean): void {
    Object.assign(this.ear, { u: p[0], v: p[1], y });
    if (!this.hum) { const s = this.terminal.sounds, o = inside && s ? this.o.sound?.() : null; if (!o || !s) return; this.hum = new HallSound(o.ctx, o.out, s); this.folk.heard = (what, u, v, h) => { if (Math.abs(h - this.ear.y) < 2) this.hum?.small(what, Math.hypot(u - this.ear.u, v - this.ear.v)); }; }
    if ((this.heardFor -= dt) > 0) return; this.heardFor = 0.2;
    let n = 0, stair = 99; for (const q of this.folk.souls) if (q.on && Math.abs(q.y - y) < 7) { const d = Math.hypot(q.u - p[0], q.v - p[1]); if (d < 45) n += 1 - d / 45; }
    for (const m of this.terminal.data!.movers) if (m.run) { const a = m.b[0] - m.a[0], b = m.b[1] - m.a[1], t = Math.max(0, Math.min(1, ((p[0] - m.a[0]) * a + (p[1] - m.a[1]) * b) / (a * a + b * b))), h = m.ya + (m.yb - m.ya) * t; stair = Math.min(stair, Math.hypot(m.a[0] + a * t - p[0], m.a[1] + b * t - p[1], h - y)); }
    this.hum.update(0.2, inside ? 1 : 0, Math.min(1, n / 16), stair);
  }
  /** as bright as the halls are: by day what comes in at the glass and the roof, the lamps by night */
  private light(night: number): void {
    const k = 1 - night; HALL.over.value.setRGB(0.62 * k + 0.74 * night, 0.62 * k + 0.68 * night, 0.61 * k + 0.58 * night); HALL.under.value.setRGB(0.36 * k + 0.32 * night, 0.345 * k + 0.29 * night, 0.32 * k + 0.24 * night); HALL.key.value.setRGB(0.62 * k + 0.2 * night, 0.62 * k + 0.18 * night, 0.62 * k + 0.15 * night);
  }
  private draw(dt: number, now: { camera: THREE.Camera; at: V3 }): void {
    const B = this.bodies, L = this.bags, C = now.camera.position, reach = this.o.mobile ? 62 : 125, T = this.t; B.group.visible = L.group.visible = true; B.begin(); L.begin(); this.near.length = 0;
    for (const p of this.folk.souls) {
      const k = this.kept[p.id]!; if (!B.has(p.id)) continue; const w = p.on ? toWorld(p.u, p.v) : null; let see = false, d = 0;
      if (w) { d = Math.hypot(w[0] - C.x, w[1] - C.z, p.y + 1 - C.y); if (d < reach) { this.sphere.center.set(w[0], p.y + 0.95, w[1]); if (this.frustum.intersectsSphere(this.sphere)) { const h = this.terminal.hallAt(p.u, p.v, p.y); see = h ? this.halls.has(h) || d < 14 : true; } } }
      if (!see || !w) { if (k.seen) { B.hide(p.id); k.seen = false; } continue; }
      const x = w[0] - MID[0], z = w[1] - MID[1], yaw = p.yaw + TURN, out = p.level === 0 && SITE.out(p.u, p.v) ? 0.6 : 0, s = Math.sin(yaw), c = Math.cos(yaw);
      // (walking from a step's speed up, till they're all but still)
      k.walk = p.ride >= 0 ? p.speed > 0.3 : k.walk ? p.speed > 0.05 : p.speed > 0.14;
      const sat = p.sat, way = sat >= 1 ? (p.child ? "sit0" : p.stance === "phone" ? "sit1" : p.stance === "eat" ? "eat" : p.stance === "doze" ? "doze" : "sit0") : wayOf(p, k.walk);
      B.place(p.id, x, p.y, z, yaw, way, sat, T, dt, p.gone, out, Math.min(p.show, d > reach - 8 ? (reach - d) / 8 : 1)); k.seen = true;
      if (d < 16) this.near.push([p.id, d]);
      if (p.show < 0.5) continue;
      const size = B.people[p.id]!.scale, own = B.reachOf(p.id);
      L.put("dark", x + s * 0.16 * sat, p.y + 0.012, z + c * 0.16 * sat, yaw, 0, 0, 0.74 * size, 1, (0.74 + 0.25 * sat) * size);
      if (p.case_ && !p.child) {
        // (pulled along behind, tipped; stood up beside them when they stop, by their chair, or before their knee where there's a bench: its handle where their hand is, pose.ts HANDLES)
        const pull = sat > 0 ? 0 : k.walk ? 1 : 0; k.tilt += (pull - k.tilt) * Math.min(1, dt * 5); const e = k.tilt, [r0, , a0] = HANDLES.stand, [r1, , a1] = HANDLES.pull, up = (-a0 - 0.1) * (1 - e) + (-a1 + 0.51) * e, over = r0 + (r1 - r0) * e, back = up + ((p.table ? up : -0.68) - up) * sat, side = over + ((p.table ? 0.52 : 0.3) - over) * sat;
        const cx = x - (s * back + c * side) * own, cz = z - (c * back - s * side) * own; k.cyaw = yaw;
        L.put("case", cx, p.y, cz, k.cyaw, 0.62 * e, 0, own, own, own, k.case_); if (d < 45) L.put("dark", cx, p.y + 0.013, cz, k.cyaw, 0, 0, 0.62, 1, 0.5);
      }
      if (p.cart) L.put("cart", x, p.y, z, yaw, 0, 0, own);
      if (p.meal && sat > 0.9 && d < 48) {
        L.put(p.meal === "cup" ? "saucer" : "tray", x + s * 0.27 - c * (p.meal === "cup" ? 0.15 * own : 0), p.y + 0.748, z + c * 0.27 + s * (p.meal === "cup" ? 0.15 * own : 0), yaw);
        // (the cup's in their hand, down to the table and up to the mouth, tipped as it gets there)
        if (way === "eat") { B.held(p.id, "cup", x, p.y, z, yaw, HAND); const up = Math.max(0, HAND.y - p.y - 0.748 - CUP); HAND.y = Math.max(HAND.y, p.y + 0.748 + CUP); L.lay("cup", HAND, LIES.setFromEuler(LEAN.set(-Math.min(0.75, up * 2.2), yaw, 0, "YXZ")), 1, k.pack); }
      }
      if (p.trolley) L.put("trolley", x + s * 0.3 * sat, p.y, z + c * 0.3 * sat, yaw, 0, 0, own, own, own, k.case_);
      if (p.pack && d < 60) { if (sat > 0.5) L.put("pack", x + s * 0.42 + c * 0.3, p.y + 0.23, z + c * 0.42 - s * 0.3, yaw + 0.5, 0, 0, 1, 1, 1, k.pack); else L.put("pack", x - s * 0.1 * size, p.y + 1.2 * size, z - c * 0.1 * size, yaw, 0.06, 0, size * (p.child ? 1.05 : 1), size, size, k.pack); }
      if ((way === "phone" || way === "sit1" || way === "walkPhone" || way === "call" || way === "walkCall") && d < 22) L.lay("phone", B.held(p.id, "phone", x, p.y, z, yaw, HAND, LIES), LIES);
      // (stood on its lower edge in both hands)
      if (p.board && way === "board") { const up = HANDLES.board[1] * own + 0.145, f = HANDLES.board[2] * own; L.put("board", x + s * f, p.y + up, z + c * f, yaw, -0.06, 0, 1, 1, 1, null, Math.max(0, boardsNames.indexOf(p.board))); }
    }
    for (const b of this.folk.loose) {
      if (b.s < 0 && !b.belt) continue; const w = toWorld(b.u, b.v); if (Math.hypot(w[0] - C.x, w[1] - C.z) > 70) continue; const h = this.terminal.hallAt(b.u, b.v, b.y); if (h && !this.halls.has(h)) continue;
      L.put(b.tall ? "lying" : "lying", w[0] - MID[0], b.y, w[1] - MID[1], b.yaw + TURN, 0, 0, b.tall ? 1 : 0.86, b.tall ? 1 : 0.9, b.tall ? 1 : 0.84, caseColour(Math.floor(b.hue * 1e6)));
    }
    L.end(); this.stats.drawn = B.stats.drawn;
    if ((this.fine -= dt) <= 0) { this.fine = 0.2; B.refine(this.near.sort(near2)); }
  }
  /** (the doors open for them too) */
  doorsFor(u: number, v: number): boolean { for (const p of this.folk.souls) if (p.on && p.level === 0 && p.v > SITE.doors && Math.abs(p.u - u) < 3.4 && Math.abs(p.v - v) < 3.4 && p.speed > 0.1) return true; return false; }
  /** where the children out on the kerb are, for whoever's driving there */
  kerbside(into: THREE.Vector3[]): void {
    if (!this.live || !this.filled) return;
    for (const p of this.folk.souls) if (p.child && p.on && p.level === 0 && p.v > SITE.doors - 5) { const w = toWorld(p.u, p.v), at = this.small.get(p.id) ?? new THREE.Vector3(); this.small.set(p.id, at); into.push(at.set(w[0], p.y, w[1])); }
  }
  /** who's within `r` of there, the nearest first (to be spoken to) */
  by(at: V3, r: number): Soul | null { const p = toLocal(at.x, at.z); let best: Soul | null = null, bd = r; for (const q of this.folk.souls) if (q.on && Math.abs(q.y - at.y) < 1.4) { const d = Math.hypot(q.u - p[0], q.v - p[1]); if (d < bd) { bd = d; best = q; } } return best; }
  dispose(): void { this.hum?.dispose(); this.hum = null; this.solids?.dispose(); this.bodies.dispose(); this.bags.dispose(); this.making = null; }
}
export { G };

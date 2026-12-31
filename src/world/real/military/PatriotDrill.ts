/**
 * The Patriots' drill at Al-Bariq, going on (drill.ts has the clock, the order and the flight): the sirens, the launcher turning and
 * raising its tubes, the missile, its smoke and its light, its noise when that gets to you. The clock always runs; the rest is only
 * there while there's a drill and you're near enough to see or hear some of it.
 */
import * as THREE from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import type { Bang, DrillHeard } from "../../../engine/audio/DrillSound";
import { ENV } from "../../env/shared";
import type { Arms } from "./base/Arms";
import { BASE, BATTERY, toWorldUV } from "./base/layout";
import { SIRENS } from "./base/edge";
import { Bits, burning, Burst, Glows, Grit, Trail } from "./drillAir";
import { clearOf, DrillClock, emptyAt, FIRES_AT, INSIDE, LAUNCHERS, MISSILE, plan, PLAN, recoil, rocks, roundAt, shaken, SOUND, upAt, whereAt, working, type Flight, type Flying, type Launch } from "./drill";
import { SAM } from "./patriotParts";
import { BLOWS, LaunchCloud } from "./launchCloud";
import { SamRig } from "./SamRig";

/** seen from this far off at most (from the ground, and so much further for each metre up: the haze lies low; from the city there's nothing of it to see, so nothing's worked out there), heard from this far, m; its launch smoke, and people clear of it, only from near */
const SEEN = 24000, HIGHER = 8, HEARD = 19000, CLOSE = 2600;
/** how long left smoke takes to fade away, s */
const FADES = 16;
/** pushed back by the blast this near, m */
const BLAST = 26;
export interface DrillWorld {
  scene: THREE.Object3D; mobile: boolean; arms: Arms;
  /** whatever's in the air now: yours, the patrols, the airliners */
  flying: () => Flying[];
  wind: () => { windX: number; windZ: number };
  /** you're on foot at (x, z): shoved this way */
  push: (x: number, z: number, how: number) => void;
  /** the ground shakes under you: how hard, 0 … 1; `jolt`: the blow as the blast gets to you, else it's rolling on (ten times a second) */
  shake?: (k: number, jolt: boolean) => void;
  /** a flash that lights everything about, 0 … 1 */
  flash: (k: number) => void;
}
interface Shot { f: Flight; tube: number; /** when it was fired and when it burst, s into the drill */ fired: number | null; burst: number | null; mesh: THREE.Mesh | null; /** its blast has got to you */ felt?: boolean }

const P = { x: 0, y: 0, z: 0 }, Q = { x: 0, y: 0, z: 0 }, D = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
export class PatriotDrill {
  readonly clock: DrillClock;
  /** at your own word it goes this much faster till it fires; and it's been called back, and turns home the way it came */
  private haste = 1; back = false; private asked = false;
  /** what's going on (null: nothing): for the sound, the area's name and the people there */
  now: Launch | null = null; heard: DrillHeard | null = null;
  readonly stats = { drills: 0, held: 0, dropped: 0 };
  private readonly group = new THREE.Group(); private shots: Shot[] = []; private readonly bangs: Bang[] = []; private readonly fired: { t: number; f: Flight }[] = [];
  private rig: SamRig | null = null; private trails: Trail[] = []; private bursts: Burst[] = []; private bits: Bits[] = []; private grit: Grit | null = null; private lids: Lid | null = null; private glows: Glows | null = null; private smoke: LaunchCloud | null = null; private missile: THREE.Mesh | null = null;
  private shook = 0; private look = 0;
  /** `every`: how often by itself, s (Infinity: only when it's asked to) */
  constructor(private readonly o: DrillWorld, every?: number) { this.clock = new DrillClock(every); this.group.name = "patriot drill"; this.group.visible = false; o.scene.add(this.group); }

  /** s into the drill that's on (null: none) */
  get into(): number | null { return this.now ? this.clock.into : null; }
  /** the launcher whose place is to be kept clear just now */
  get clearing(): string | null { const t = this.into; return this.now && !this.gone && t !== null && t > PLAN.clear && t < PLAN.home ? this.now.site : null; }
  /** Is it on, for somebody at (x, z)? (the word on the area's bar) */
  about(x: number, z: number): boolean { const t = this.into; return t !== null && t < PLAN.home && Math.hypot(x - BASE.x, z - BASE.z) < 5000; }
  /** Begin one now (for a look). */
  begin(): void { this.end(); if (!Number.isFinite(this.clock.every)) this.clock.set(180); this.clock.next(); }

  /** another has its launcher now: only its missiles and their smoke are left of it */
  private gone = false; /** it begins already raised */ private quick = false;
  /** what the others have taken (the drill by itself leaves them be) */
  taken: ((site: string) => boolean) | null = null;
  /** its launcher, as long as it has it */
  get site(): string | null { return this.now && !this.gone ? this.now.site : null; }
  get allFired(): boolean { return !!this.now && this.shots.every(s => s.fired !== null); }
  get allBurst(): boolean { return !!this.now && this.shots.every(s => s.burst !== null); }
  /** can it still be called back? */
  get recall(): boolean { return !!this.now && !this.quick && !this.back && !this.gone && this.shots.every(s => s.fired === null) && (this.into ?? 99) < PLAN.fire; }
  /** The launcher given up to the next launch from it: that one, and how far into it to begin, for the tubes to go on from where they are. */
  handOver(): { again: Launch; into: number } | null {
    const l = this.now, t = this.into; if (!l || t === null || t >= PLAN.home) { this.letGo(); return null; }
    this.letGo(); return { again: l, into: t < PLAN.back ? PLAN.fire - 3 : PLAN.turn + (PLAN.aimed - 1.5 - PLAN.turn) * (1 - (t - PLAN.back) / (PLAN.home - PLAN.back)) };
  }
  private round: { by: number; up: number; over: number; t: number } | null = null;
  private letGo(): void { this.gone = true; if (this.rig) this.rig.group.visible = false; }
  /** s till it fires */
  get wait(): number { return Math.max(0, PLAN.fire - (this.into ?? 0)) / this.haste; }
  /** Fire that launcher's, one missile or two. */
  launch(site: string, many: number, on: { again: Launch; into: number } | null = null, loud = true, r: () => number = Math.random): "ok" | "far" {
    if (this.tooFar) return "far"; const l = plan(r, [], site, many, on?.again)!;
    this.end(); this.begun(l); this.haste = HASTE; this.asked = true; this.quick = !!on; if (!loud) this.told_.sirens = []; this.clock.go(on?.into ?? 0); return "ok";
  }
  /** The whole session's drill: the same for everybody by `r`. */
  drill(r: () => number): void { if (this.tooFar) return; const l = plan(r, []); if (!l || this.taken?.(l.site)) return; this.end(true); this.begun(l); this.clock.go(0); }
  /** Sent up to meet something coming down on the base (raid.ts): it's fired in `fires` s. */
  meet(l: Launch, fires: number, on: { again: Launch; into: number } | null = null): boolean {
    if (this.tooFar) return false; this.end(); this.begun(l); this.asked = true; const into = on ? Math.max(0, PLAN.fire - Math.max(2.5, fires)) : 0; this.quick = !!on; this.haste = Math.max(1, (PLAN.fire - 1 - into) / Math.max(1, fires - 1)); this.told_.sirens = []; this.clock.go(into);
    // (still up from the last: its tubes come round to this one)
    if (on) this.round = { by: on.again.aim - l.aim, up: on.into > PLAN.aimed ? 1 : 0, over: Math.max(1.5, Math.min(6, fires - 1.2)), t: 0 }; return true;
  }
  /** Call it back, if nothing's been fired: it turns home again. */
  cancel(): boolean { if (!this.recall) return false; this.back = true; return true; }
  /** (as far as was known last: nothing of it could be seen from there) */
  tooFar = false;

  /** Each frame; `dt` 0 while the game's paused. `you`: where you're standing. */
  update(dt: number, camera: THREE.PerspectiveCamera, you: { x: number; y: number; z: number }): void {
    const eye = camera.position, off = Math.hypot(eye.x - BASE.x, eye.z - BASE.z);
    const most = Math.min(60000, SEEN + Math.max(0, eye.y) * HIGHER); this.tooFar = off > most; if (this.clock.tick(dt)) this.start(off > most);
    if (this.now && dt > 0) { const t = this.clock.into ?? 0; if (this.back) { this.clock.shift(-dt * (1 + this.haste)); if (t <= 0.05) { this.end(); return; } } else if (t < PLAN.fire - 1) this.clock.shift(dt * (this.haste - 1)); }
    if (this.leaving.length) this.drift(dt, camera.far * 0.96); const l = this.now, t = this.clock.into; if (!l) return; if (t !== null) this.got = t; if (t === null || off > most + 4000) { this.end(); return; }
    const near = Math.hypot(eye.x - l.x, eye.z - l.z), far = camera.far * 0.96, { windX, windZ } = this.o.wind(); this.group.visible = true;
    if (this.round) this.round.t += dt; if (dt > 0) this.fly(dt, t, near, you);
    this.launcher(l, t, near); this.draw(dt, t, near, eye, far, windX, windZ);
    this.heard = Math.min(near, off) < HEARD ? this.told(t) : null;
  }

  private start(tooFar: boolean): void {
    this.end(true); if (tooFar) { this.clock.drop(); return; }
    const l = plan(Math.random, this.o.flying()); if (!l || this.taken?.(l.site)) { this.clock.drop(); this.stats.dropped++; return; }
    this.begun(l);
  }
  private begun(l: Launch): void {
    this.round = null; this.haste = 1; this.back = this.asked = this.gone = this.quick = false; this.now = l; this.stats.drills++; this.shots = l.shots.map(f => ({ f, tube: f.tube, fired: null, burst: null, mesh: null }));
    if (!this.glows) { const m = this.o.mobile; this.glows = new Glows(this.group); this.trails = [new Trail(this.group, m), new Trail(this.group, m)]; this.bursts = [new Burst(this.group, m), new Burst(this.group, m)]; this.bits = [new Bits(this.group, m), new Bits(this.group, m)]; this.grit = new Grit(this.group, m); this.lids = new Lid(this.group, m); }
    this.told_.sirens = [...LAUNCHERS.map(q => ({ x: q.x, z: q.z })), ...SIRENS.map(([u, v]) => { const [x, z] = toWorldUV(u, v); return { x, z }; })]; this.told_.n++;
  }
  /** Smoke left hanging when its launch is over, or its launcher's wanted again: it goes on drifting, and fades away. */
  private readonly leaving: { f: Flight; trail: Trail; burst: Burst | null; age: number; stop: number; left: number }[] = []; private readonly spare: { trails: Trail[]; bursts: Burst[] } = { trails: [], bursts: [] };
  /** how far into it it was last, s */ private got = 0;
  private leave(): void {
    const m = this.o.mobile; this.shots.forEach((s, i) => {
      const t = this.got; if (s.fired === null || !this.trails[i]!.mesh.visible) return; const age = t - s.fired; if (this.leaving.length > (m ? 2 : 6)) return;
      this.leaving.push({ f: s.f, trail: this.trails[i]!, burst: s.burst !== null && this.bursts[i]!.mesh.visible ? this.bursts[i]! : null, age, stop: (s.burst ?? t) - s.fired, left: FADES }); this.trails[i] = this.spare.trails.pop() ?? new Trail(this.group, m); if (this.leaving.at(-1)!.burst) this.bursts[i] = this.spare.bursts.pop() ?? new Burst(this.group, m);
    });
  }
  private drift(dt: number, far: number): void {
    const { windX, windZ } = this.o.wind(); for (let i = this.leaving.length; i--;) {
      const q = this.leaving[i]!; q.age += dt; q.left -= dt; const k = q.left / FADES, soft = k * k * (3 - 2 * k); if (q.left <= 0) { q.trail.hide(); this.spare.trails.push(q.trail); if (q.burst) { q.burst.hide(); this.spare.bursts.push(q.burst); } this.leaving.splice(i, 1); continue; }
      q.trail.keep = soft; q.trail.update(q.f, q.age, q.stop, windX, windZ, far); if (q.burst) { whereAt(q.f, q.stop, P); q.burst.keep = soft; q.burst.update(P.x, P.y, P.z, q.age - q.stop, windX, windZ, far); }
    } if (!this.now) this.group.visible = this.leaving.length > 0;
  }
  private end(keep = false): void {
    if (this.now) this.leave();
    if (this.now && this.rig && !this.gone) { this.rig.group.visible = false; const s = this.o.arms.launcher(this.now.site); if (s) s.away = false; }
    for (const s of this.shots) s.mesh?.removeFromParent(); this.shots = []; this.fired.length = this.bangs.length = 0; this.now = null; this.heard = null; for (const q of [...this.trails, ...this.bursts, ...this.bits]) q.hide(); this.grit?.hide(); this.lids?.hide(); this.glows?.begin(1); this.glows?.done(); if (this.smoke) this.smoke.smoke.mesh.visible = false; this.group.visible = this.leaving.length > 0; if (!keep) this.clock.drop();
  }

  // ---- the missiles ----------------------------------------------------------------------------------------
  private fly(dt: number, t: number, near: number, you: { x: number; y: number; z: number }): void {
    const { shots } = this, l = this.now!; this.look -= dt; this.feel(dt, t, l, you); let all: Flying[] | null = null;
    shots.forEach((s, i) => {
      const due = PLAN.fire + (l.due?.[i] ?? i * PLAN.second);
      // (something's come by meanwhile: it waits till that's gone, or isn't fired at all)
      if (s.fired === null && t >= due && t < due + 8) { if (!this.asked && !clearOf(s.f, all ??= this.o.flying(), 0)) { this.stats.held++; return; }
        s.fired = t; this.trails[i]!.lay(s.f); this.fired.push({ t, f: s.f }); this.bangs.push({ t, x: s.f.from[0], y: s.f.from[1], z: s.f.from[2], what: "launch" });
        const dx = you.x - l.x, dz = you.z - l.z, d = Math.hypot(dx, dz); if (d < BLAST && Math.abs(you.y - BASE.y) < 5) this.o.push(dx / (d || 1), dz / (d || 1), 1 - d / BLAST * 0.6);
        if (near < CLOSE) { (this.smoke ??= new LaunchCloud(this.group, this.o.mobile)).begin(); }
      }
      if (s.fired === null || s.burst !== null) return; const a = t - s.fired;
      if (a < BLOWS && near < CLOSE) this.blow(s, a, dt);
      let end = a >= s.f.time;
      // (and if anything still gets in its way, it bursts there and then, well short of it; at your own word it's let get up and away first)
      if (!end && this.look <= 0 && (!this.asked || a > 4)) { whereAt(s.f, a, P); whereAt(s.f, a + 0.1, Q); const vx = (Q.x - P.x) * 10, vy = (Q.y - P.y) * 10, vz = (Q.z - P.z) * 10; for (const o of all ??= this.o.flying()) for (let k = 0; k <= 2.4 && !end; k += 0.2) if (Math.hypot(P.x + vx * k - o.x - o.vx * k, P.y + vy * k - o.y - o.vy * k, P.z + vz * k - o.z - o.vz * k) < 800) end = a > 1; }
      if (end) { s.burst = s.fired + Math.min(a, s.f.time); whereAt(s.f, s.burst - s.fired, P); this.bangs.push({ t: s.burst, x: P.x, y: P.y, z: P.z, what: "burst" }); if (s.mesh) s.mesh.visible = false; }
    }); if (this.look <= 0) this.look = 0.2;
  }
  /** the ground under you: the blow, and its rolling on while the motor's near enough to feel */
  private feel(dt: number, t: number, l: Launch, you: { x: number; y: number; z: number }): void {
    const go = this.o.shake; if (!go) return; const d = Math.hypot(you.x - l.x, you.z - l.z); if (d > 700 || you.y - BASE.y > 60) return; let k = 0;
    for (const s of this.shots) {
      if (s.fired === null) continue; const a = t - s.fired, then = a - d / SOUND; if (then < 0) continue; const on = then < s.f.burn && (s.burst === null || then < s.burst - s.fired);
      if (on) whereAt(s.f, then, P); const now = shaken(d, a, on ? Math.hypot(P.x - you.x, P.y - you.y, P.z - you.z) : Infinity); if (!s.felt) { s.felt = true; go(now, true); } k = Math.max(k, now);
    }
    if ((this.shook -= dt) > 0) return; this.shook = 0.1; if (k > 0.02) go(k, false);
  }
  /** The blast out of the back of its tube, down on the sand behind, and off every way there is (launchCloud.ts). */
  private blow(s: Shot, a: number, dt: number): void {
    const l = this.now!, way = l.yaw + l.aim, bx = -Math.sin(way), bz = -Math.cos(way), back = SAM.pin[0] / Math.tan(FIRES_AT), c = INSIDE * Math.cos(FIRES_AT), [x, y, z] = s.f.from;
    this.smoke!.blow({ x: l.x, y: BASE.y, z: l.z, hx: l.x + bx * back - Math.sin(l.yaw) * 6, hz: l.z + bz * back - Math.cos(l.yaw) * 6, bx, bz, k: 1 }, a, dt, this.clock.t, [x - bx * c, y + INSIDE * Math.sin(FIRES_AT), z - bz * c]);
  }

  // ---- what's seen -----------------------------------------------------------------------------------------
  private launcher(l: Launch, t: number, near: number): void {
    if (this.gone) return; const s = this.o.arms.launcher(l.site); if (!s?.group) return; const seen = near < 2400; if (!seen && !this.rig?.ready) return;
    const rig = this.rig ??= new SamRig(this.o.mobile); if (!rig.group.parent) this.group.add(rig.group);
    if (!rig.build(s.group)) return; rig.group.visible = seen; s.away = seen;
    // (it rocks on its jacks as its weight's stopped, and is thrown back as one goes; the tubes shiver on their pin)
    let k = rocks(t); for (const q of this.shots) if (q.fired !== null) k += recoil(t - q.fired); let aim = roundAt(l, t), up = upAt(t); const w = this.round; if (w) { const e = Math.min(1, w.t / w.over), q = 1 - e * e * (3 - 2 * e); aim = l.aim + w.by * q; up = Math.max(up, FIRES_AT * w.up); if (e >= 1 && t >= PLAN.fire) this.round = null; } rig.stand(s.m, aim, k);
    rig.pose(aim, up + k * 0.45, i => emptyAt(l, i, t, this.shots[i]?.fired ?? Infinity));
  }
  private draw(dt: number, t: number, near: number, eye: THREE.Vector3, far: number, windX: number, windZ: number): void {
    const g = this.glows!, night = ENV.night.value; let lit = 0; g.begin(far);
    this.shots.forEach((s, i) => {
      if (s.fired === null) return; const a = t - s.fired, stop = (s.burst ?? Infinity) - s.fired; this.trails[i]!.update(s.f, a, stop, windX, windZ, far);
      if (s.burst === null) {
        whereAt(s.f, a, P); whereAt(s.f, a + 0.03, Q); D.set(Q.x - P.x, Q.y - P.y, Q.z - P.z); if (D.lengthSq() < 1e-6) { const w = this.now!.yaw + this.now!.aim, c = Math.cos(FIRES_AT); D.set(Math.sin(w) * c, Math.sin(FIRES_AT), Math.cos(w) * c); } D.normalize();
        // (its fins feel for the way: it noses about a little as it's turned over to its point, less and less)
        if (a > 0.35 && a < 4) { const w = 0.05 * Math.min(1, (a - 0.35) * 4) * Math.exp(-(a - 0.35) * 1.3); D.x += w * Math.sin(a * 12.5); D.y += w * 0.6 * Math.sin(a * 15 + 1); D.z += w * Math.cos(a * 11.2); D.normalize(); } const d = Math.hypot(P.x - eye.x, P.y - eye.y, P.z - eye.z);
        if (d < 3500) { const m = s.mesh ??= this.body(); m.visible = true; m.position.set(P.x, P.y, P.z); m.quaternion.setFromUnitVectors(UP, D); m.rotateY(a * 0.9); } else if (s.mesh) s.mesh.visible = false;
        if (a < s.f.burn) {
          const f = 0.86 + 0.14 * Math.sin(this.clock.t * 71) * Math.sin(this.clock.t * 43), tail = MISSILE.long * 0.5, x = P.x - D.x * tail, y = P.y - D.y * tail, z = P.z - D.z * tail, high = y - BASE.y;
          const dies = Math.min(1, (s.f.burn - a) / 0.35), up = Math.min(1, a / 0.05), long = (15 + 6 * Math.min(1, a / 3) + Math.sin(this.clock.t * 97) * 0.5) * (0.35 + 0.65 * dies) * up;
          // (higher up, in thinner air, its flame spreads)
          burning(g, x, y, z, D, 1.15 + high / 4200, long, f * dies, d, night);
          if (high < 700) g.add("pool", x, BASE.y + 0.12, z, 45 + high * 1.6, (0.25 + 1.5 * night) * f / (1 + (high / 60) ** 2), 0.6);
          lit = Math.max(lit, 0.5 * f * Math.exp(-near / 900) / (1 + (high / 160) ** 2)); this.smoke?.smoke.fire(i as 0 | 1, x, y, z, 2.6 * f, FLAME);
        } else this.smoke?.smoke.fire(i as 0 | 1, 0, 0, 0, 0);
        // the flash as it leaves
        if (a < 0.3) g.add("star", s.f.from[0] + D.x * INSIDE, s.f.from[1] + D.y * INSIDE, s.f.from[2] + D.z * INSIDE, 9, 3 * (1 - a / 0.3), 0.4);
      } else {
        const b = t - s.burst; whereAt(s.f, s.burst - s.fired, P); this.bursts[i]!.update(P.x, P.y, P.z, b, windX, windZ, far); this.smoke?.smoke.fire(i as 0 | 1, 0, 0, 0, 0);
        whereAt(s.f, Math.max(0, s.burst - s.fired - 0.05), Q); this.bits[i]!.update(P.x, P.y, P.z, (P.x - Q.x) * 20, (P.y - Q.y) * 20, (P.z - Q.z) * 20, b, windX, windZ, far);
        // (a flash whiter than the sun, a second one as what was left of its fuel goes, and the glow of the fire in the smoke after)
        if (b < 2.6) { const k = Math.exp(-b * 4), q = Math.exp(-b * 15), again = b > 0.13 ? Math.exp(-(b - 0.13) * 7) : 0, d = Math.hypot(P.x - eye.x, P.y - eye.y, P.z - eye.z);
          g.add("star", P.x, P.y, P.z, 90 + 90 * Math.min(1, b * 8), 3 * Math.exp(-b * 9), 0.55); g.add("star", P.x, P.y, P.z, 420 + 560 * night, 9 * q * (0.45 + night), 0.12); g.add("star", P.x + D.x, P.y - 22, P.z + 14, 120, 6 * again, 0.7);
          if (b < 1.4) g.add("ring", P.x, P.y, P.z, 30 + 343 * b * (1 + 0.5 * Math.exp(-b * 5)), 0.05 * (1 - b / 1.4) ** 2, 0); lit = Math.max(lit, 0.5 * Math.max(k, again * 0.7) * Math.exp(-d / 11000)); }
      }
    }); g.done();
    // the sand jumping, and the lid's bits
    let last: Shot | null = null; for (const s of this.shots) if (s.fired !== null) last = s; const l = this.now!;
    if (last && !this.gone && near < 500) { this.grit!.update(l.x, BASE.y, l.z, t - last.fired!, windX, windZ); } else this.grit?.hide();
    if (last && near < 900) this.lids!.update(last.f, t - last.fired!, BASE.y); else this.lids?.hide();
    // (at night it lights the walls, the masts and the undersides of the clouds a little as well)
    if (lit * night > 0.02 && dt > 0) this.o.flash(lit * night);
    if (this.smoke) { if (near < CLOSE + 600) this.smoke.smoke.update(this.clock.t, windX * 0.7, windZ * 0.7); else this.smoke.smoke.mesh.visible = false; }
  }
  /**
   * The missile, as the launcher's own (a PAC-2: 5.31 m long, 0.41 m through, 0.92 m over its fins): a long ogive nose of another stuff,
   * pale body in its sections, four long swept strakes growing into the tail, its four steering fins behind them, the nozzle; nose +y.
   */
  private body(): THREE.Mesh {
    if (!this.missile) {
      const R = MISSILE.wide / 2, L = MISSILE.long / 2, at: number[] = [], col: number[] = [], put = (g: THREE.BufferGeometry, c: (y: number) => readonly [number, number, number]) => { const q = g.index ? g.toNonIndexed() : g, p = q.getAttribute("position").array as Float32Array; for (let i = 0; i < p.length; i += 9) { const k = c((p[i + 1]! + p[i + 4]! + p[i + 7]!) / 3); for (let e = 0; e < 9; e++) at.push(p[i + e]!); col.push(...k, ...k, ...k); } };
      const prof: THREE.Vector2[] = [new THREE.Vector2(0.001, -L + 0.1), new THREE.Vector2(R * 0.6, -L + 0.06), new THREE.Vector2(R * 0.74, -L), new THREE.Vector2(R * 0.8, -L + 0.02), new THREE.Vector2(R, -L + 0.16)]; for (const y of [-1.72, -1.7, -0.62, -0.6, -0.54, -0.52, 0.86, 0.88, 0.95, 0.97, 1.44, 1.46]) prof.push(new THREE.Vector2(R, y));
      for (let i = 0; i <= 14; i++) { const k = i / 14; prof.push(new THREE.Vector2(Math.max(0.001, R * (1 - k ** 1.75) ** 0.62), L - 1.1 + 1.1 * k)); }
      const white = [0.9, 0.89, 0.85] as const, dark = [0.09, 0.09, 0.09] as const; put(new THREE.LatheGeometry(prof, 28), y => (y > L - 0.09 ? [0.3, 0.3, 0.3] : y > L - 1.1 ? [0.74, 0.69, 0.58] : y > 1.44 && y < 1.462 || y > -0.602 && y < -0.52 || y > 0.88 && y < 0.95 ? dark : y < -L + 0.14 ? [0.05, 0.045, 0.04] : y < -1.7 ? [0.72, 0.7, 0.66] : white));
      // (a fin: its root along the body, its tip further back; thick at the root, thin at the tip)
      for (let i = 0; i < 4; i++) { const t = i * Math.PI / 2 + Math.PI / 4, c = Math.cos(t), s = Math.sin(t), q = (r: number, y: number, e: number) => [c * r - s * e, y, s * r + c * e];
        for (const [r0, y0, y1, r1, t0, t1, e0] of [[R * 0.98, -1.95, -0.75, R + 0.2, -1.95, -1.6, 0.016], [R * 0.9, -2.6, -2.02, R + 0.255, -2.58, -2.2, 0.018]] as const) { const e1 = e0 * 0.3, A = q(r0, y0, e0), B = q(r0, y1, 0), C = q(r1, t1, 0), E = q(r1, t0, e1), A2 = q(r0, y0, -e0), E2 = q(r1, t0, -e1), f = [...A, ...B, ...C, ...A, ...C, ...E, ...A2, ...C, ...B, ...A2, ...E2, ...C, ...A, ...E, ...E2, ...A, ...E2, ...A2], g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(f, 3)); put(g, () => (y0 < -2.2 ? [0.62, 0.61, 0.58] : white)); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); const smooth = mergeVertices(g, 1e-4); smooth.computeVertexNormals(); this.missile = new THREE.Mesh(smooth, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.05, side: THREE.DoubleSide })); this.missile.castShadow = !this.o.mobile;
    }
    const m = this.missile.clone(); this.group.add(m); return m;
  }
  private readonly told_: { n: number; t: number; works?: DrillHeard["works"]; sirens: { x: number; z: number }[]; fired: { t: number; f: Flight }[]; bangs: Bang[] } = { n: 0, t: 0, sirens: [], fired: this.fired, bangs: this.bangs };
  private told(t: number): DrillHeard {
    const l = this.now!; this.told_.t = t; if (this.gone) this.told_.works = undefined; else { const w = working(l, t), k = this.asked ? 1.25 : 1; this.told_.works = { x: l.x, y: BASE.y + 3, z: l.z, turn: Math.min(1, w.turn * k), lift: Math.min(1, w.lift * k) }; }
    return this.told_;
  }
}
/** The lid of a tube as the missile goes out through it: torn to pieces, thrown ahead and to the sides, tumbling, and lying where they fall till the drill's over. */
class Lid {
  private readonly mesh: THREE.InstancedMesh; private readonly how: number[][] = [];
  constructor(parent: THREE.Object3D, mobile: boolean) {
    const n = mobile ? 9 : 18, g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, 0, -0.4, 0.45, 0, -0.5, 0.1, 0, 0.55, 0.45, 0, -0.5, 0.5, 0.06, 0.3, 0.1, 0, 0.55], 3)); g.computeVertexNormals();
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: "#5b5140", roughness: 0.9, side: THREE.DoubleSide }), n); this.mesh.name = "bits of a lid"; this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.castShadow = !mobile; parent.add(this.mesh);
    let s = 23; const r = () => (s = (s * 48271) % 2147483647) / 2147483647; for (let i = 0; i < n; i++) this.how.push([6 + r() * 22, (r() - 0.5) * 11, (r() - 0.35) * 9, 0.07 + 0.3 * r() ** 2, r() * 6.3, 5 + r() * 16, r() * 6.3, 0.5 + r() * 1.1]);
  }
  update(f: Flight, a: number, floor: number): void {
    this.mesh.visible = a >= 0; if (a < 0) return; whereAt(f, 0, P); whereAt(f, 0.3, Q); D.set(Q.x - P.x, Q.y - P.y, Q.z - P.z).normalize(); const sx = D.z, sz = -D.x, h = Math.hypot(sx, sz) || 1, x0 = P.x + D.x * (INSIDE + 0.1), y0 = P.y + D.y * (INSIDE + 0.1), z0 = P.z + D.z * (INSIDE + 0.1);
    this.how.forEach(([on, side, up, size, turn, spin, lie, drag], i) => {
      const vx = D.x * on! + sx / h * side!, vy = D.y * on! + up!, vz = D.z * on! + sz / h * side!, at = (t: number): number => { const e = (1 - Math.exp(-drag! * t)) / drag!; return y0 + vy * e - 9.81 / drag! * (t - e); };
      // (when it's down it stays there)
      let t = a; if (at(a) < floor + 0.03) { let lo = 0, hi = a; for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (at(m) > floor + 0.03 || m < vy / 9.81) lo = m; else hi = m; } t = hi; }
      const e = (1 - Math.exp(-drag! * t)) / drag!, down = t < a; E.set(down ? 0.06 : turn! + spin! * t, down ? lie! : lie! + spin! * 0.6 * t, 0); LQ.setFromEuler(E); LM.compose(LP.set(x0 + vx * e, down ? floor + 0.03 : at(t), z0 + vz * e), LQ, LS.set(size! * 1.4, size!, size! * 1.4)); this.mesh.setMatrixAt(i, LM);
    }); this.mesh.instanceMatrix.needsUpdate = true;
  }
  hide(): void { this.mesh.visible = false; }
}
const E = new THREE.Euler(), LQ = new THREE.Quaternion(), LM = new THREE.Matrix4(), LP = new THREE.Vector3(), LS = new THREE.Vector3();
/** at your own word: thirty seconds' getting ready in about twelve */
const HASTE = 2.6;
const FLAME = new THREE.Color(1.0, 0.5, 0.2);

/** where a launcher's men wait while it's fired: out by the way in and well clear (their number 0, 1): the wall's opening, then the place, plan */
export function clearSpot(site: string, n: number): [readonly [number, number], readonly [number, number]] {
  const b = BATTERY.find(q => q.name === site)!, du = Math.abs(b.u) > 1700 ? Math.sign(b.u) : 0, dv = du ? 0 : b.v > 0 ? 1 : -1, e = n ? 1.1 : -1.1;
  return [[b.u + du * 21 + dv * e, b.v + dv * 21 + du * e], [b.u + du * 47 + dv * e, b.v + dv * 47 + du * e]];
}

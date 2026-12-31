/**
 * The HIMARS at Al-Bariq (الراجمة): sent a spot of Kuwait's empty desert or anywhere in Iraq, its pod turns and lifts and its rockets go, one after the other, up over
 * the country and down onto it (rocket.ts has the flight, desert.ts where they may come down). Its motors' smoke and light are the
 * Patriots' (drillAir.ts); its noise comes when it gets to you. A game's launcher: no more to it than is seen.
 */
import * as THREE from "three";
import type { Bang, DrillHeard } from "../../../engine/audio/DrillSound";
import { ENV } from "../../env/shared";
import { rng } from "../../kit/Kit";
import { BASE } from "./base/layout";
import { whereAt } from "./drill";
import { Bits, burning, Burst, Glows, Grit, Shock, Trail } from "./drillAir";
import { BLOWS, HitCloud, LaunchCloud } from "./launchCloud";
import { loadHimars } from "./jetModel";
import { aimFor, EACH, liftFor, NEAR, POD, ROCKET, rocketFlight, slew, STANDS, type P3 } from "./rocket";

const LOADS = 2800, SEEN = 2400, CLOSE = 2600, SOUND = 343, KEEPS = 70, UP = new THREE.Vector3(0, 1, 0), D = new THREE.Vector3(), P = { x: 0, y: 0, z: 0 }, Q = { x: 0, y: 0, z: 0 };
export const HOW_MANY = [1, 2, 3, 6] as const;
export interface HimarsWorld {
  scene: THREE.Object3D; mobile: boolean; wind(): { windX: number; windZ: number };
  heightAt(x: number, z: number): number;
  /** it's come down there: the fire, the dust, the hole */ blast(x: number, y: number, z: number): void;
  /** the ground shakes under you, 0 … 1 */ shake(k: number): void;
  /** you're on foot at (x, z): thrown this way */ push(x: number, z: number, how: number): void;
  /** a flash that lights everything about, 0 … 1 */ flash(k: number): void;
}
/** a salvo as the others are told of it */
export interface Salvoed { many: number; seed: number }
interface Order { r: () => number; seed: number; mine: boolean; x: number; y: number; z: number; many: number; gone: number; aim: number; up: number; next: number; held: number; hits: number }
interface Shot { seed: number; mine: boolean; f: ReturnType<typeof rocketFlight>; at: number; down: number; mesh: THREE.Object3D | null; trail: Trail; told: boolean }
interface Salvo { began: number; ends: number; heard: { n: number; t: number; sirens: []; fired: { t: number; f: Shot["f"] }[]; bangs: Bang[] } }

export class Himars {
  many: (typeof HOW_MANY)[number] = 1;
  readonly stats = { fired: 0, landed: 0 };
  /** where the last were sent */
  target: { x: number; z: number } | null = null;
  private t = 0; private readonly orders: Order[] = []; private readonly shots: Shot[] = []; private salvos: Salvo[] = []; private count = 0;
  private readonly aim = { at: 0, v: 0 }; private readonly lift = { at: POD.stowed as number, v: 0 }; private idle = 0; private readonly empty = [false, false, false, false, false, false]; private kick = 0;
  private readonly group = new THREE.Group(); private readonly truck = new THREE.Group(); private asked = false; private parts: Record<"turn" | "pod" | "barrel" | "rod", THREE.Object3D> | null = null; private caps: THREE.Mesh[] = []; private holes: THREE.Mesh[] = [];
  private readonly trails: Trail[] = []; private glows: Glows | null = null; private readonly bursts: { b: Burst; bits: Bits; s: Shot | null }[] = []; private grit: Grit | null = null; private readonly shocks: Shock[] = []; private dust: HitCloud | null = null; private smoke: LaunchCloud | null = null; private rocket: THREE.Group | null = null; private readonly waits: { at: number; k: number }[] = [];
  /** `landed`: one's come down at (x, z); its own number, and whether it was sent from here */
  constructor(private readonly o: HimarsWorld & { landed?: (x: number, z: number, seed: number, mine: boolean) => void }) { this.group.name = "himars"; o.scene.add(this.group); this.truck.position.set(STANDS.x, BASE.y, STANDS.z); this.truck.rotation.y = STANDS.yaw; this.truck.visible = false; this.group.add(this.truck); }

  /** its place is to be kept clear just now */
  get clearing(): boolean { return this.orders.length > 0 || this.idle > 0 && this.idle < 9; }
  /** what's flying to where, for the map */
  get marks(): { x: number; z: number }[] { return [...this.orders, ...this.shots.filter(s => this.t < s.down).map(s => ({ x: s.f.to[0], z: s.f.to[2] }))]; }
  /** Send `many` there. The caller's made sure it's empty desert. `by`: another player's. */
  fire(x: number, z: number, by?: Salvoed, seed = Math.floor(Math.random() * 0x100000000)): "ok" | "near" {
    if (Math.hypot(x - STANDS.x, z - STANDS.z) < NEAR) return "near"; const y = this.o.heightAt(x, z);
    if (!by) this.target = { x, z }; const s = by?.seed ?? seed; this.orders.push({ r: rng(s), seed: s, mine: !by, x, y, z, many: by?.many ?? this.many, gone: 0, aim: aimFor(x, z), up: liftFor([x, y, z]), next: 0, held: 0, hits: 0 }); return "ok";
  }
  get busy(): boolean { return this.waiting || this.shots.some(s => this.t < s.down); }
  /** one's still to go */
  get waiting(): boolean { return this.orders.length > 0; }
  /** the one in front of those in the air: where it is, which way it's going, how long it's been gone */
  get lead(): { x: number; y: number; z: number; dx: number; dy: number; dz: number; age: number } | null {
    const s = this.shots.find(q => this.t < q.down); if (!s) return null; const a = this.t - s.at, p = whereAt(s.f, a, { x: 0, y: 0, z: 0 }) as { x: number; y: number; z: number }, b = Math.max(0, Math.min(a, s.f.time - 0.05)); whereAt(s.f, b, P); whereAt(s.f, b + 0.04, Q);
    const l = Math.hypot(Q.x - P.x, Q.y - P.y, Q.z - P.z) || 1; return { x: p.x, y: p.y, z: p.z, dx: (Q.x - P.x) / l, dy: (Q.y - P.y) / l, dz: (Q.z - P.z) / l, age: a };
  }
  /** s till the next one hits, those still being aimed too; null when there's none */
  get hitsIn(): number | null {
    let first = Infinity; for (const s of this.shots) if (s.down > this.t) first = Math.min(first, s.down - this.t); if (first < Infinity) return first;
    const o = this.orders[0]; if (!o) return null; if (!o.hits) o.hits = this.t + this.readyIn(o) + rocketFlight(0, o.aim, o.up, [o.x, o.y, o.z]).time; return Math.max(0, o.hits - this.t);
  }
  /** s since the last one hit */
  get since(): number { return this.t - this.hitAt; }
  private hitAt = -1e9;
  /** s till it's round and up, and has steadied */
  private readyIn(o: Order): number { const l = { ...this.lift }, a = { ...this.aim }; let t = 0; for (; t < 60 && (l.at !== o.up || a.at !== o.aim); t += 1 / 30) this.bring(l, a, o, 1 / 30); return t + 1.1 - o.held; }
  /** up clear of the cab before it turns */
  private bring(l: { at: number; v: number }, a: { at: number; v: number }, o: Order, dt: number): void { slew(l, o.up, "lift", dt); if (l.at > 0.36 || Math.abs(a.at - o.aim) < 0.05) slew(a, o.aim, "turn", dt); }
  /** What's not been fired yet stays where it is. */
  cancel(): boolean { const any = this.orders.length > 0; this.orders.length = 0; return any; }
  /** what it says of itself */
  state(): string {
    const n = this.hitsIn; return n === null ? "Ready" : `Hits in ${Math.floor(Math.ceil(n) / 60)}:${String(Math.ceil(n) % 60).padStart(2, "0")}`;
  }

  /** Each frame; `dt` 0 while the game's paused. `you`: where you're standing. */
  update(dt: number, camera: THREE.PerspectiveCamera, you: { x: number; y: number; z: number }): void {
    const eye = camera.position, off = Math.hypot(eye.x - STANDS.x, eye.z - STANDS.z), near = off < SEEN && eye.y < 4000; this.t += dt;
    if (off < LOADS && !this.asked) { this.asked = true; void loadHimars().then(g => this.build(g)).catch(() => { this.asked = false; }); }
    if (dt > 0) { this.work(dt, off, you); this.fly(eye, you); }
    this.truck.visible = near && !!this.parts; if (this.truck.visible) this.pose();
    this.draw(dt, eye, camera.far * 0.96, off);
  }
  /** what's to be heard: each salvo by itself */
  get heard(): (DrillHeard | null)[] { return this.salvos.map(s => (s.heard.t = this.t - s.began, s.heard)); }

  private work(dt: number, off: number, you: { x: number; y: number; z: number }): void {
    const o = this.orders[0]; this.kick *= Math.exp(-dt * 4.5);
    if (!o) {
      // (nothing to do: it waits a while, then comes round and lies down again)
      this.idle += dt; if (this.idle > 14) { const home = Math.abs(this.aim.at) < 0.15; slew(this.aim, 0, "turn", dt); slew(this.lift, home ? POD.stowed : Math.max(0.42, Math.min(this.lift.at, 0.56)), "lift", dt); } return;
    }
    this.idle = 0; if (!o.gone && this.empty.filter(e => !e).length < o.many) this.empty.fill(false);
    this.bring(this.lift, this.aim, o, dt);
    if (this.aim.at !== o.aim || this.lift.at !== o.up) return; o.held += dt; if (o.held < 1.1 || this.t < o.next) return;
    const i = this.empty.indexOf(false), a = o.r() * 6.283, far = 18 + o.r() * 34, r = o.gone ? far : 0, x = o.x + Math.sin(a) * r, z = o.z + Math.cos(a) * r, to: P3 = [x, this.o.heightAt(x, z), z], f = rocketFlight(i, o.aim, o.up, to);
    let s = this.salvos.at(-1); if (!s || o.gone === 0) { s = { began: this.t, ends: 0, heard: { n: ++this.count, t: 0, sirens: [], fired: [], bangs: [] } }; this.salvos.push(s); if (this.salvos.length > 4) this.salvos.shift(); }
    const t = this.t - s.began, down = this.t + f.time; s.ends = down + KEEPS; s.heard.fired.push({ t, f }); s.heard.bangs.push({ t, x: f.from[0], y: f.from[1], z: f.from[2], what: "launch" }, { t: t + f.time, x: to[0], y: to[1], z: to[2], what: "hit" });
    const m = this.o.mobile, most = m ? 3 : 14, used = this.shots.map(q => q.trail), trail = this.trails.find(q => !used.includes(q)) ?? (this.trails.length < most ? (this.trails.push(new Trail(this.group, m)), this.trails.at(-1)!) : this.shots[0]!.trail);
    for (const q of [...this.shots]) if (q.trail === trail) { if (this.t < q.down) continue; q.mesh?.removeFromParent(); this.shots.splice(this.shots.indexOf(q), 1); }
    trail.lay(f); this.shots.push({ seed: (o.seed + o.gone) >>> 0, mine: o.mine, f, at: this.t, down, mesh: null, trail, told: false }); this.empty[i] = true; this.kick = 1; this.stats.fired++; o.gone++; o.next = this.t + EACH; if (o.gone >= o.many) this.orders.shift();
    if (off < 1500) this.waits.push({ at: this.t + off / SOUND, k: Math.exp(-off / 260) });
    const dx = you.x - STANDS.x, dz = you.z - STANDS.z, d = Math.hypot(dx, dz), bx = -Math.sin(STANDS.yaw + o.aim), bz = -Math.cos(STANDS.yaw + o.aim); if (d < 30 && Math.abs(you.y - BASE.y) < 5 && (dx * bx + dz * bz) / (d || 1) > 0.2) this.o.push(dx / (d || 1), dz / (d || 1), 1 - d / 60);
    if (off < CLOSE) { (this.smoke ??= new LaunchCloud(this.group, m)).begin(); }
  }

  private fly(eye: THREE.Vector3, you: { x: number; y: number; z: number }): void {
    for (let i = this.shots.length; i--;) {
      const s = this.shots[i]!; if (!s.told && this.t >= s.down) {
        s.told = true; this.stats.landed++; this.hitAt = this.t; if (s.mesh) { s.mesh.removeFromParent(); s.mesh = null; } const [x, y, z] = s.f.to, d = Math.hypot(x - eye.x, y - eye.y, z - eye.z); this.o.blast(x, y, z); this.o.landed?.(x, z, s.seed, s.mine);
        if (d < 6000) this.waits.push({ at: this.t + d / SOUND, k: 2.2 * Math.exp(-d / 1100) }); const dx = you.x - x, dz = you.z - z, h = Math.hypot(dx, dz); if (h < 110) this.o.push(dx / (h || 1), dz / (h || 1), 1.4 - h / 130); if (d < 5000) { (this.dust ??= new HitCloud(this.group, this.o.mobile)).hit(x, y, z, this.t); }
      }
      if (this.t > s.down + KEEPS) { s.trail.hide(); this.shots.splice(i, 1); }
    }
    this.salvos = this.salvos.filter(s => this.t < s.ends || this.orders.length > 0 && s === this.salvos.at(-1));
    for (let i = this.waits.length; i--;) if (this.t >= this.waits[i]!.at) { const k = this.waits.splice(i, 1)[0]!.k; if (k > 0.02) this.o.shake(Math.min(1, k)); }
  }

  // ---- what's seen -----------------------------------------------------------------------------------------
  private build(g: THREE.Group): void {
    const turn = new THREE.Group(), of = (n: string) => g.getObjectByName(`${n}_`)!; g.traverse(o => { if (o instanceof THREE.Mesh) { o.castShadow = !this.o.mobile; o.receiveShadow = true; } });
    turn.position.set(0, POD.pin[0] - 1.36, POD.turn); this.truck.add(of("truck"), turn); const pod = new THREE.Group(), barrel = new THREE.Group(), rod = new THREE.Group(), tubes = new THREE.Group();
    turn.add(of("turn"), pod, barrel, rod); pod.add(of("pod"), tubes); barrel.add(of("barrel")); rod.add(of("rod")); pod.position.set(0, 1.36, POD.pin[1] - POD.turn); tubes.rotation.x = -POD.stands;
    // (its tubes: a lid on each till it's fired; then dark, front and back)
    const lid = new THREE.SphereGeometry(POD.r * 2.2, 20, 5, 0, 2 * Math.PI, 0, 0.47).rotateX(Math.PI / 2).translate(0, 0, -POD.r * 1.96), disc = new THREE.CircleGeometry(POD.r * 0.93, 20), sand = new THREE.MeshStandardMaterial({ color: "#8d7850", roughness: 0.8 }), dark = new THREE.MeshStandardMaterial({ color: "#060504", roughness: 1, side: THREE.DoubleSide });
    for (const [x, h] of POD.tubes) { const c = new THREE.Mesh(lid, sand), b = new THREE.Mesh(disc, dark), e = new THREE.Mesh(disc, dark); c.position.set(x, h, POD.to); b.position.set(x, h, POD.to + 0.012); e.position.set(x, h, POD.from - 0.012); e.rotation.y = Math.PI; tubes.add(c, b, e); this.caps.push(c); this.holes.push(b, e); }
    this.parts = { turn, pod, barrel, rod };
  }
  private pose(): void {
    const { turn, pod, barrel, rod } = this.parts!, up = this.lift.at + this.kick * 0.014 * Math.sin((1 - this.kick) * 15); turn.rotation.y = this.aim.at; pod.rotation.x = POD.stands - up; this.truck.rotation.x = -this.kick * 0.006 * Math.cos(this.aim.at) * Math.sin((1 - this.kick) * 11);
    const py = 1.36, pz = POD.pin[1] - POD.turn, y = py + 2 * Math.sin(up), z = pz + 2 * Math.cos(up), ly = 1.2, lz = -0.7, a = Math.atan2(y - ly, z - lz); barrel.position.set(0, ly, lz); rod.position.set(0, y, z); barrel.rotation.x = rod.rotation.x = -a;
    this.empty.forEach((e, i) => { this.caps[i]!.visible = !e; this.holes[i * 2]!.visible = this.holes[i * 2 + 1]!.visible = e; });
  }
  private draw(dt: number, eye: THREE.Vector3, far: number, off: number): void {
    if (!this.shots.length) { this.grit?.hide(); for (const q of this.shocks) q.hide(); for (const q of this.bursts) { q.b.hide(); q.bits.hide(); q.s = null; } if (this.glows?.mesh.visible) { this.glows.begin(far); this.glows.done(); } if (this.smoke?.smoke.mesh.visible || this.dust?.smoke.mesh.visible) this.puffed(off); return; }
    const g = this.glows ??= new Glows(this.group), night = ENV.night.value, { windX, windZ } = this.o.wind(); let lit = 0, hot = 0; g.begin(far);
    for (const s of this.shots) {
      const a = this.t - s.at, f = s.f; s.trail.keep = (s.down + KEEPS - this.t) / 16; s.trail.update(f, a, f.time, windX, windZ, far);
      if (a < f.time) {
        whereAt(f, a, P); whereAt(f, a + 0.03, Q); D.set(Q.x - P.x, Q.y - P.y, Q.z - P.z); if (D.lengthSq() < 1e-6) { const w = STANDS.yaw + this.aim.at, u = this.lift.at; D.set(Math.sin(w) * Math.cos(u), Math.sin(u), Math.cos(w) * Math.cos(u)); } D.normalize();
        if (Math.hypot(P.x - eye.x, P.y - eye.y, P.z - eye.z) < 3500) { const m = s.mesh ??= this.body(); m.visible = true; m.position.set(P.x, P.y, P.z); m.quaternion.setFromUnitVectors(UP, D); m.rotateY(a * 5); } else if (s.mesh) s.mesh.visible = false;
        if (a < f.burn) {
          const w = 0.86 + 0.14 * Math.sin(this.t * 83) * Math.sin(this.t * 47), x = P.x - D.x * 1.97, y = P.y - D.y * 1.97, z = P.z - D.z * 1.97, high = y - BASE.y;
          burning(g, x, y, z, D, 0.85, 14 * w, w, Math.hypot(x - eye.x, y - eye.y, z - eye.z), night); if (high < 700) g.add("pool", x, BASE.y + 0.12, z, 40 + high * 1.6, (0.25 + 1.5 * night) * w / (1 + (high / 60) ** 2), 0.6);
          lit = Math.max(lit, 0.45 * w * Math.exp(-off / 900) / (1 + (high / 160) ** 2)); if (hot < 2) this.smoke?.smoke.fire(hot++ as 0 | 1, x, y, z, 2.4 * w, FLAME); if (a < BLOWS && dt > 0 && off < CLOSE) this.blow(s, a, dt);
        }
      } else {
        const b = a - f.time, [x, y, z] = f.to, d = Math.hypot(x - eye.x, y - eye.y, z - eye.z); this.burst(s, b, windX, windZ, far); this.shock(s, b, far, windX, windZ); if (b < 1.6) g.add("ring", x, y + 4, z, 14 + 343 * b, 0.07 * (1 - b / 1.6) ** 2, 0); if (b < 1.6) { const k = Math.exp(-b * 3.2); g.add("star", x, y + 14, z, 90 + 60 * Math.min(1, b * 8), 4 * Math.exp(-b * 8), 0.55); g.add("pool", x, y + 0.2, z, 520, 3 * k * (0.3 + night), 0.6); lit = Math.max(lit, 0.4 * k * Math.exp(-d / 2500)); }
      }
    }
    const last = this.shots.at(-1)!; if (off < 500) (this.grit ??= new Grit(this.group, this.o.mobile)).update(STANDS.x, BASE.y, STANDS.z, this.t - last.at, windX, windZ); else this.grit?.hide();
    for (; hot < 2; hot++) this.smoke?.smoke.fire(hot as 0 | 1, 0, 0, 0, 0); g.done(); if (lit * night > 0.02 && dt > 0) this.o.flash(lit * night); this.puffed(off);
  }
  /** where one's come down: a ball of fire and dark smoke standing up out of the sand, and bits flung out of it */
  private burst(s: Shot, b: number, windX: number, windZ: number, far: number): void {
    if (b >= 48) return; let q = this.bursts.find(e => e.s === s); if (!q) { q = this.bursts.find(e => !e.s || !this.shots.includes(e.s) || this.t - e.s.down > 47); if (!q && this.bursts.length < (this.o.mobile ? 2 : 6)) this.bursts.push(q = { b: new Burst(this.group, this.o.mobile), bits: new Bits(this.group, this.o.mobile), s }); if (!q) return; q.s = s; }
    const [x, y, z] = s.f.to; q.b.update(x, y + 44 + Math.min(b, 14) * 6 + 34 * (1 - Math.exp(-b * 2)), z, b, windX, windZ, far, 0.78, 0.34); q.bits.update(x, y + 3, z, 0, 420, 0, b < 9 ? b : 99, windX, windZ, far);
  }
  /** the blow of it going off along the sand, every way */
  private shock(s: Shot, b: number, far: number, windX: number, windZ: number): void {
    if (b >= Shock.LASTS) return; let q = this.shocks.find(e => e.of === s); if (!q) { q = this.shocks.find(e => e.done) ?? (this.shocks.length < 3 ? new Shock(this.group, this.o.mobile) : undefined); if (!q) return; if (!this.shocks.includes(q)) this.shocks.push(q); q.of = s; q.lay(s.f.to, this.o.heightAt); } q.update(b, far, windX, windZ);
  }
  private puffed(off: number): void { const { windX, windZ } = this.o.wind(); this.dust?.update(this.t, windX * 0.8, windZ * 0.8); if (this.smoke) { if (off < CLOSE + 600) this.smoke.smoke.update(this.t, windX * 0.7, windZ * 0.7); else this.smoke.smoke.mesh.visible = false; } }
  /** the blast out of the back of the tube, down on the gravel and off every way there is */
  private blow(s: Shot, a: number, dt: number): void {
    const w = STANDS.yaw + aimFor(s.f.to[0], s.f.to[2]), bx = -Math.sin(w), bz = -Math.cos(w), c = Math.cos(this.lift.at), [x, y, z] = s.f.from;
    this.smoke!.blow({ x: STANDS.x, y: BASE.y, z: STANDS.z, hx: x + bx * 5.4, hz: z + bz * 5.4, bx, bz, k: 0.62 }, a, dt, this.t, [x - bx * c * 2, y + Math.sin(this.lift.at) * 2, z - bz * c * 2]);
  }
  /** the rocket: a long olive body with a pointed nose, small fins behind it, folded out as it leaves, and four little ones at the nose; nose +y */
  private body(): THREE.Object3D {
    if (!this.rocket) {
      const R = ROCKET.wide / 2, L = ROCKET.long / 2, prof: [number, number][] = [[0.001, -L], [R * 0.72, -L], [R, -L + 0.1]]; for (let i = 0; i <= 10; i++) { const k = i / 10; prof.push([Math.max(0.001, R * Math.sqrt(1 - k ** 1.7)), L - 0.72 + 0.72 * k]); }
      const g = this.rocket = new THREE.Group(), paint = (c: string) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, side: THREE.DoubleSide }), at = (y: number, h: number, c: string) => { const b = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.012, R * 1.012, h, 18), paint(c)); b.position.y = y; g.add(b); };
      g.add(new THREE.Mesh(new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(...p)), 20), paint("#66694c"))); at(L - 0.86, 0.05, "#c9a43a"); at(-L + 0.5, 0.04, "#2c2d26");
      const fins: number[] = []; for (const [n, y, long, out] of [[6, -L + 0.04, 0.3, 0.2], [4, L - 0.62, 0.12, 0.09]] as const) for (let i = 0; i < n; i++) { const t = i / n * 2 * Math.PI, c = Math.cos(t), s = Math.sin(t), q = (r: number, h: number) => [c * r, h, s * r], A = q(R * 0.95, y), B = q(R + out, y), C = q(R + out, y + long * 0.45), E = q(R * 0.95, y + long); fins.push(...A, ...B, ...C, ...A, ...C, ...E); }
      const f = new THREE.BufferGeometry(); f.setAttribute("position", new THREE.Float32BufferAttribute(fins, 3)); f.computeVertexNormals(); g.add(new THREE.Mesh(f, paint("#3c3e30"))); g.traverse(o => { o.castShadow = !this.o.mobile; });
    }
    const m = this.rocket.clone(); this.group.add(m); return m;
  }
}
const FLAME = new THREE.Color(1.0, 0.5, 0.2);

/**
 * Iraq's answer to the HIMARS (raid.ts has its flight): as each rocket lands there a missile goes up, and a minute or so later comes
 * down on Al-Bariq. The sirens sound all over the base from the moment it's fired, and the Patriots go up to meet it: mostly they
 * stop it, and now and then one gets through. It's worked out wherever you are; what's seen and heard of it, where you're near enough.
 */
import * as THREE from "three";
import type { Bang, DrillHeard } from "../../../engine/audio/DrillSound";
import { ENV } from "../../env/shared";
import { rng } from "../../kit/Kit";
import { SIRENS } from "./base/edge";
import { toWorldUV } from "./base/layout";
import { LAUNCHERS, SOUND, type Flight } from "./drill";
import { Bits, burning, Burst, Glows, Shock, Trail } from "./drillAir";
import type { HimarsWorld } from "./Himars";
import { HitCloud } from "./launchCloud";
import { aimPoint, arcAt, downAt, firedFrom, RAID, STOPS, stretch } from "./raid";

type P3 = readonly [number, number, number];
/** how much of its way in is seen, s; how long its smoke and fire last after, s; how soon before they meet the launcher's told, s */
const IN = 22, KEEPS = 62, WARNED = 25, UP = new THREE.Vector3(0, 1, 0), D = new THREE.Vector3(), P = { x: 0, y: 0, z: 0 }, Q = { x: 0, y: 0, z: 0 };
export interface RaidWorld extends HimarsWorld {
  /** two Patriots to be at those places at those times, s from now */ meet(to: readonly [P3, P3], at: readonly [number, number], r: () => number): boolean;
  iraq(x: number, z: number): boolean; say(text: string): void;
}
interface Missile {
  r: () => number; /** which way it's missed by */ wide: number; from: P3; to: P3; at: number; /** when each Patriot's to meet it, s after it went */ met: readonly [number, number];
  /** which of them stops it (0, 1; 2: neither), and whether they've been asked for */ stopped: 0 | 1 | 2; asked: boolean;
  up: Flight; down: Flight; /** its way in, as it's heard */ heard: { t: number; f: Flight }; smoke: Trail; tail: Trail; mesh: THREE.Object3D | null; /** when it was over, and how */ end: number; hit: boolean; told: boolean; b: Burst | null; bits: Bits | null; shock: Shock | null;
}

export class Retaliation {
  private t = 0; private readonly all: Missile[] = []; private readonly group = new THREE.Group(); private glows: Glows | null = null; private dust: HitCloud | null = null; private body: THREE.Group | null = null;
  private readonly spare: { smoke: Trail; tail: Trail }[] = []; private readonly bursts: { b: Burst; bits: Bits; shock: Shock }[] = []; private readonly waits: { at: number; k: number }[] = [];
  private began = 0; private sent = 0; private through = 0; private n = 0; private ends = -1; private readonly fired: { t: number; f: Flight }[] = []; private readonly bangs: Bang[] = [];
  private readonly told = { n: 0, t: 0, sirens: [...SIRENS.map(([u, v]) => { const [x, z] = toWorldUV(u, v); return { x, z }; }), ...LAUNCHERS.map(l => ({ x: l.x, z: l.z }))], quiet: 0, fired: this.fired, bangs: this.bangs };
  readonly stats = { sent: 0, stopped: 0, through: 0 };
  constructor(private readonly o: RaidWorld, private readonly r: () => number = Math.random) {
    this.group.name = "retaliation"; o.scene.add(this.group);
  }

  /** anything still on its way */
  get flying(): number { return this.all.filter(m => this.t < m.end).length; }
  /** what the radar has: where each is just now, and how long till it's at the base */
  get tracks(): { x: number; z: number; left: number }[] { return this.all.filter(m => this.t >= m.at && this.t < m.end).map(m => { arcAt(m.from, m.to, this.t - m.at, P); return { x: P.x, z: P.z, left: m.at + RAID.time - this.t }; }); }
  /** how many have got through, this attack */
  get got(): number { return this.through; }
  /** what's coming down where, for the map */
  get marks(): { x: number; z: number }[] { return this.all.filter(m => this.t < m.end).map(m => ({ x: m.to[0], z: m.to[2] })); }
  /** the sirens are going */
  get alarm(): boolean { return this.ends > this.t; }
  get heard(): DrillHeard | null { return this.t < this.ends + 45 && this.n ? this.told : null; }

  /** One of the HIMARS' rockets has landed there. */
  /** `by`: its number, and how many it was answered with elsewhere: the same missiles for everybody. How many it is. */
  landed(x: number, z: number, by?: { seed: number; many?: number }): number {
    if (!this.o.iraq(x, z)) return 0; const r = by ? rng(by.seed) : this.r;
    const first = !this.alarm, many = by?.many ?? (first ? 2 : 1);
    if (first) { this.began = this.t; this.sent = this.through = 0; this.fired.length = this.bangs.length = 0; this.told.n = ++this.n; }
    let went = 0; for (let i = 0; i < many && this.flying < RAID.most; i++, went++) this.go(x, z, i * 2.2, r);
    if (first && went) this.o.say("Iraq has fired back at Al-Bariq Air Base. The Patriots are getting ready"); return many;
  }

  /** A whole wave at once, in a war (War.ts): from those places, one after the other, `apart` s between them. */
  wave(from: readonly { x: number; z: number }[], many: number, seed: number, apart: number): void {
    const r = rng(seed); if (!this.alarm) { this.began = this.t; this.sent = this.through = 0; this.fired.length = this.bangs.length = 0; this.told.n = ++this.n; }
    for (let i = 0; i < many; i++) { const s = from[i % from.length]!, a = r() * 2 * Math.PI, d = 25 + r() * 30; this.go(s.x + Math.sin(a) * d, s.z + Math.cos(a) * d, i * apart, r, true); }
  }

  private go(x: number, z: number, late: number, r: () => number, there = false): void {
    const [fx, fz] = there ? [x, z] : firedFrom(x, z, this.o.iraq, r), from: P3 = [fx, this.o.heightAt(fx, fz) + 4, fz], a = aimPoint(r), to: P3 = [a[0], this.o.heightAt(a[0], a[2]), a[2]];
    const met = [downAt(from, to, RAID.met[0]), downAt(from, to, RAID.met[1])] as const, q = r(), q2 = r(), stopped = q < STOPS[0] ? 0 : q2 < STOPS[1] ? 1 : 2, over = stopped === 2 ? RAID.time : met[stopped]!, at = this.t + late;
    const up = stretch(from, to, 0, RAID.burn), down = stretch(from, to, RAID.time - IN, RAID.time), m = this.o.mobile, look = { last: 40, pieces: m ? 110 : 200 };
    const free = this.spare.pop() ?? { smoke: new Trail(this.group, m, look), tail: new Trail(this.group, m, { ...look, width: 0.5, thick: 0.45 }) }; free.smoke.lay(up); free.tail.lay(down);
    const s = at - this.began, heard = { t: s + RAID.time - IN, f: stopped === 2 ? down : stretch(from, to, RAID.time - IN, over) };
    this.all.push({ r, wide: r() * 6.283, heard, from, to, at, met, stopped: stopped as 0 | 1 | 2, asked: false, up, down, ...free, mesh: null, end: at + over, hit: stopped === 2, told: false, b: null, bits: null, shock: null });
    this.fired.push({ t: s, f: up }, heard); this.bangs.push({ t: s, x: from[0], y: from[1], z: from[2], what: "launch" });
    if (stopped === 2) this.bangs.push({ t: s + over, x: to[0], y: to[1], z: to[2], what: "hit" });
    this.sent++; this.stats.sent++; this.ends = Math.max(this.ends, at + RAID.time + 8); this.told.quiet = this.ends - this.began;
  }

  /** Each frame; `dt` 0 while the game's paused. `you`: where you're standing. */
  update(dt: number, camera: THREE.PerspectiveCamera, you: { x: number; y: number; z: number }): void {
    this.t += dt; this.told.t = this.t - this.began; if (!this.all.length && !this.waits.length) { if (this.glows?.mesh.visible) { this.glows.begin(1); this.glows.done(); } if (this.dust?.smoke.mesh.visible) this.puffed(); return; }
    if (dt > 0) this.work(camera.position, you); this.draw(dt, camera.position, camera.far * 0.96);
  }

  private work(eye: THREE.Vector3, you: { x: number; y: number; z: number }): void {
    for (let i = this.all.length; i--;) {
      const m = this.all[i]!, a = this.t - m.at;
      if (!m.asked && a > m.met[0] - WARNED && a < m.met[0]) {
        // (one that isn't going to stop it goes by, a little wide)
        const place = (k: 0 | 1): P3 => { arcAt(m.from, m.to, m.met[k]!, P); const w = m.stopped <= k ? 0 : 85; return [P.x + w * Math.cos(k * 2 + m.wide), P.y + w * 0.4, P.z + w * Math.sin(k * 2 + m.wide)]; };
        m.asked = this.o.meet([place(0), place(1)], [m.met[0] - a, m.met[1] - a], m.r);
        // (none of them's free in time: nothing stops this one)
        if (!m.asked && a > m.met[0] - 14) { m.asked = true; if (m.stopped < 2) { m.stopped = 2; m.hit = true; m.end = m.at + RAID.time; m.heard.f = m.down; this.bangs.push({ t: m.end - this.began, x: m.to[0], y: m.to[1], z: m.to[2], what: "hit" }); } }
      }
      if (!m.told && this.t >= m.end) {
        m.told = true; if (m.mesh) { m.mesh.removeFromParent(); m.mesh = null; }
        if (m.hit) { this.through++; this.stats.through++; this.crash(m, eye, you); } else this.stats.stopped++;
        if (this.all.every(q => q.told)) this.o.say(this.through ? `${this.through === 1 ? "One missile" : `${this.through} missiles`} got through and hit the base` : "The Patriots stopped every missile. The base is safe");
      }
      if (this.t > m.end + KEEPS) { m.smoke.hide(); m.tail.hide(); this.spare.push({ smoke: m.smoke, tail: m.tail }); if (m.b) { m.b.hide(); m.bits!.hide(); m.shock!.hide(); this.bursts.push({ b: m.b, bits: m.bits!, shock: m.shock! }); } this.all.splice(i, 1); }
    }
    for (let i = this.waits.length; i--;) if (this.t >= this.waits[i]!.at) { const k = this.waits.splice(i, 1)[0]!.k; if (k > 0.02) this.o.shake(Math.min(1, k)); }
  }
  /** it's come down on the base */
  private crash(m: Missile, eye: THREE.Vector3, you: { x: number; y: number; z: number }): void {
    const [x, y, z] = m.to, d = Math.hypot(x - eye.x, y - eye.y, z - eye.z), dx = you.x - x, dz = you.z - z, h = Math.hypot(dx, dz); this.o.blast(x, y, z);
    if (d < 7000) this.waits.push({ at: this.t + d / SOUND, k: 2.6 * Math.exp(-d / 1300) }); if (h < 130 && Math.abs(you.y - y) < 30) this.o.push(dx / (h || 1), dz / (h || 1), 1.4 - h / 150);
    if (d > 9000) return; (this.dust ??= new HitCloud(this.group, this.o.mobile)).hit(x, y, z, this.t);
    const q = this.bursts.pop() ?? { b: new Burst(this.group, this.o.mobile), bits: new Bits(this.group, this.o.mobile), shock: new Shock(this.group, this.o.mobile) }; m.b = q.b; m.bits = q.bits; m.shock = q.shock; q.shock.lay(m.to, this.o.heightAt);
  }

  private draw(dt: number, eye: THREE.Vector3, far: number): void {
    const g = this.glows ??= new Glows(this.group), night = ENV.night.value, { windX, windZ } = this.o.wind(); let lit = 0; g.begin(far);
    for (const m of this.all) {
      const a = this.t - m.at, over = m.end - m.at, from = RAID.time - IN; if (a < 0) { m.smoke.hide(); m.tail.hide(); continue; }
      m.smoke.keep = m.tail.keep = (m.end + KEEPS - this.t) / 16; m.smoke.update(m.up, a, RAID.burn, windX, windZ, far); if (a >= from) m.tail.update(m.down, a - from, over - from, windX, windZ, far); else m.tail.hide();
      if (a < over) {
        arcAt(m.from, m.to, a, P); arcAt(m.from, m.to, a + 0.05, Q); D.set(Q.x - P.x, Q.y - P.y, Q.z - P.z); if (D.lengthSq() < 1e-6) D.copy(UP); D.normalize(); const d = Math.hypot(P.x - eye.x, P.y - eye.y, P.z - eye.z);
        if (d < 4000) { const b = m.mesh ??= this.shape(); b.visible = true; b.position.set(P.x, P.y, P.z); b.quaternion.setFromUnitVectors(UP, D); } else if (m.mesh) m.mesh.visible = false;
        const w = 0.88 + 0.12 * Math.sin(this.t * 77) * Math.sin(this.t * 41);
        if (a < RAID.burn) { const e = RAID.long / 2; burning(g, P.x - D.x * e, P.y - D.y * e, P.z - D.z * e, D, 1.4, 19 * w, w, d, night); }
        // (coming down it's hot at the nose: a point of fire falling out of the sky)
        else if (a > from && d < 40000) { const k = Math.min(1, (a - from) / 5); g.add("star", P.x + D.x * 3, P.y + D.y * 3, P.z + D.z * 3, 13 + d * 0.0035, 1.7 * k * w, 0.75); burning(g, P.x - D.x * 3, P.y - D.y * 3, P.z - D.z * 3, D, 0.6, 11 * w, 0.55 * k * w, d, night); }
      } else if (m.b) {
        const b = a - over, [x, y, z] = m.to; if (b < 48) { m.b.update(x, y + 48 + Math.min(b, 14) * 6 + 36 * (1 - Math.exp(-b * 2)), z, b, windX, windZ, far, 0.86, 0.34); m.bits!.update(x, y + 3, z, 0, 430, 0, b < 9 ? b : 99, windX, windZ, far); }
        m.shock!.update(b, far, windX, windZ);
        if (b < 1.6) { const k = Math.exp(-b * 3.2), d = Math.hypot(x - eye.x, y - eye.y, z - eye.z); g.add("ring", x, y + 4, z, 14 + SOUND * b, 0.07 * (1 - b / 1.6) ** 2, 0); g.add("star", x, y + 14, z, 100 + 60 * Math.min(1, b * 8), 4 * Math.exp(-b * 8), 0.55); g.add("pool", x, y + 0.2, z, 560, 3 * k * (0.3 + night), 0.6); lit = Math.max(lit, 0.45 * k * Math.exp(-d / 3000)); }
      }
    }
    g.done(); if (lit * night > 0.02 && dt > 0) this.o.flash(lit * night); this.puffed();
  }
  private puffed(): void { const { windX, windZ } = this.o.wind(); this.dust?.update(this.t, windX * 0.8, windZ * 0.8); }

  /** a plain long missile that's nobody's: a pointed nose, a grey body, four fins; nose +y */
  private shape(): THREE.Object3D {
    if (!this.body) {
      const R = RAID.wide / 2, L = RAID.long / 2, prof: THREE.Vector2[] = [new THREE.Vector2(0.001, -L), new THREE.Vector2(R * 0.8, -L), new THREE.Vector2(R, -L + 0.15)]; for (let i = 0; i <= 12; i++) { const k = i / 12; prof.push(new THREE.Vector2(Math.max(0.001, R * Math.sqrt(1 - k ** 1.7)), L - 1.7 + 1.7 * k)); }
      const paint = (c: string) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, side: THREE.DoubleSide }), g = this.body = new THREE.Group(); g.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 22), paint("#7d8079")));
      const fin = new THREE.BufferGeometry(), at: number[] = []; for (let i = 0; i < 4; i++) { const c = Math.cos(i * Math.PI / 2), s = Math.sin(i * Math.PI / 2), q = (r: number, y: number) => [c * r, y, s * r]; at.push(...q(R, -L), ...q(R + 0.55, -L), ...q(R + 0.4, -L + 0.6), ...q(R, -L), ...q(R + 0.4, -L + 0.6), ...q(R, -L + 1.2)); }
      fin.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); fin.computeVertexNormals(); g.add(new THREE.Mesh(fin, paint("#4a4d49"))); g.traverse(o => { o.castShadow = !this.o.mobile; });
    }
    const m = this.body.clone(); this.group.add(m); return m;
  }
}

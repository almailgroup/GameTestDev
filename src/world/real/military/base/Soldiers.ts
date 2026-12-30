/**
 * The people of Al-Bariq, at their posts (posts.ts). Whoever's within sight of you is there and nobody else: they're the crowd's own,
 * lent (services/live/extras), dressed for it, and given back as you go. Guards carry their rifles low across the chest or slung on
 * the back (Rifle.ts); the rifles of one kind share everything they're drawn with, and from far off a plain one stands for each.
 *
 * You may walk or drive in and look round. A guard at the gate turns to you, puts a palm up, says a word and lets you by; anybody else
 * you come up to nods, or greets you. Nobody aims, nobody fires, nobody runs after you.
 */
import * as THREE from "three";
import { personWith } from "../../../../engine/character/people/look";
import type { BodyParams } from "../../../../engine/character/params";
import type { Extra } from "../../../../game/services/live/extras";
import { T, type Text } from "../../../../game/services/text";
import type { Crowd } from "../../../../playground/crowd/Crowd";
import type { FootMap } from "../../../../playground/crowd/footmap";
import { prayerPull } from "../../../life/prayer";
import { lit } from "../../../env/shared";
import { loadRifle } from "../jetModel";
import { baseOut } from "./ground";
import { BASE, BATTERY, toWorldUV } from "./layout";
import { clearSpot } from "../PatriotDrill";
import { FIRE, fireAt } from "./firing";
import { onDuty, POSTS, squadAt, type Post } from "./posts";
import { Bearer, FORMS, type RifleId } from "./Rifle";
import { Shooting } from "./Shooting";

export interface SoldiersWorld {
  scene: THREE.Scene; crowd: Crowd; foot: FootMap; mobile: boolean;
  come: (at: { x: number; z: number }, face: number) => Extra | null;
  hour: () => number;
  tell: (t: Text) => void;
  /** could you see somebody appear at (x, z)? */
  seen: (x: number, z: number) => boolean;
  driving: () => boolean;
  /** a rifle fired at the range, at (x, z); how light it is, 0 … 1 */
  shot: (x: number, z: number) => void; day: () => number;
  /** the launcher whose place is to be kept clear just now (its drill) */ clearing?: () => string | null;
}
interface Man {
  p: Post; x: number; z: number; yaw: number; e: Extra | null; b: Bearer | null; gun: THREE.Object3D | null; wait: number;
  /** which end of his way he's making for, and how long he stands yet */ leg: number; rest: number;
  /** turned to you: how long yet, and since when he last was */ heed: number; heeded: number; spoke: boolean;
  /** how far on he is on his way clear of the launcher (0: he's at his post) */ out: number;
}

const NEAR = 128, GONE = 165, PLAIN = 55, SEEN = 170;
const HALT = [T("Peace be upon you. Welcome to Al-Bariq. Slowly inside, please.", "السلام عليكم. حياك الله في البارق. شوي شوي داخل لو سمحت."), T("Good day. Go ahead, and keep clear of the taxiways.", "هلا والله. تفضل، بس ابعد عن مدارج الطيارات."), T("Welcome. Visitors' parking is on your right.", "حياك الله. مواقف الزوار على يمينك.")];
const NIGHT = T("Good evening. Lights low inside, please.", "مساء الخير. وطّي الليتات داخل لو سمحت.");
const WORDS: Record<Post["dress"], readonly Text[]> = {
  soldier: [T("Peace be upon you.", "السلام عليكم."), T("All quiet here, thank God.", "الأمور طيبة الحمد لله."), T("God give you strength.", "الله يعطيك العافية.")],
  pilot: [T("Hello! Lovely day for flying.", "هلا! الجو اليوم زين حق الطيران."), T("Mind your ears when they light up.", "دير بالك على أذونك إذا شغّلوا.")],
  groundCrew: [T("Mind the wing, brother.", "انتبه من الجناح يا أخوي."), T("She's fuelled and ready.", "معبّاية وجاهزة."), T("God give you strength.", "الله يقويك.")],
};
const CEASE = [T("Cease fire! Come back behind the line, please.", "أوقف الرمي! ارجع ورا الخط لو سمحت."), T("Rifles down! Somebody's past the line.", "نزّلوا السلاح! في أحد متعدي الخط.")];
const CARRY_ON = T("All clear. Carry on.", "الميدان خالي. كمّلوا.");
const BEHIND = T("You're welcome to watch. Stay behind the red line.", "حياك تتفرج. بس خلك ورا الخط الأحمر.");
/** each lane's paper, its middle */
const MARKS = FIRE.lanes.map(x => { const [u, v] = fireAt(x, FIRE.far), [X, Z] = toWorldUV(u, v); return new THREE.Vector3(X, BASE.y + FIRE.high, Z); });
const P = new THREE.Vector3();

export class Soldiers {
  readonly stats = { here: 0, rifles: 0 };
  private readonly men: Man[];
  private readonly guns = new Map<RifleId, { fine: THREE.Object3D | null; plain: THREE.Mesh; sling: THREE.Mesh; hung: THREE.Mesh }>();
  private readonly group = new THREE.Group();
  private asked = false; private march = 0; private said = 0; private beat = 0; private word = 0;
  /** the rifle range at work */
  readonly range: Shooting; private look0 = 0; private past = false;
  constructor(private readonly o: SoldiersWorld) {
    this.range = new Shooting(o.scene, { sound: o.shot, day: o.day });
    this.men = POSTS.map(p => { const [x, z] = toWorldUV(p.u, p.v); return { p, x, z, yaw: BASE.yaw + p.turn, e: null, b: null, gun: null, wait: 0, leg: 1, rest: 3 + (p.u * 7 % 5 + 5) % 5, heed: 0, heeded: 99, spoke: false, out: 0 }; });
    this.group.name = "soldiers' rifles"; o.scene.add(this.group);
  }
  /** who's there now, for the pictures and the tests */
  get here(): { id: string; x: number; z: number; e: Extra; bearer: Bearer | null }[] { return this.men.filter(m => m.e?.here).map(m => ({ id: m.p.id, x: m.e!.x, z: m.e!.z, e: m.e!, bearer: m.b })); }

  /** each frame, after the crowd's: where you are (your car, if you're in one), and the camera */
  update(dt: number, at: { x: number; z: number }, y: number, eye: THREE.Vector3): void {
    const you = this.you.set(at.x, y, at.z);
    const out = baseOut(you.x, you.z); if (this.last.distanceToSquared(you) > 3600) this.arrived(); this.last.copy(you);
    if (out > GONE) { this.range.hide(); if (this.stats.here) { for (const m of this.men) this.home(m); this.stats.here = 0; } this.group.visible = false; return; }
    this.group.visible = true;
    if (!this.asked) { this.asked = true; for (const id of ["m4a1", "ak47"] as const) this.gun(id); }
    if ((this.beat -= dt) <= 0) { this.beat = 0.25; this.fill(you); }
    this.said -= dt; this.word -= dt;
    this.drill(dt); this.shoot(dt, you); let here = 0, rifles = 0;
    for (const m of this.men) {
      if (!m.e) continue;
      if (!m.e.here) { this.home(m); m.wait = 4; continue; }
      here++; this.go(m, dt, you); if (m.b) { this.carry(m, dt, eye); rifles++; }
    }
    this.stats.here = here; this.stats.rifles = rifles;
  }

  // ---- who's there -----------------------------------------------------------------------------------------
  private wanted(p: Post, hour: number, pray: { go: number; pray: boolean }): boolean {
    if (p.does === "pray") return pray.pray || pray.go > 0.75;
    // (while it lasts those off duty are at it, and the drill waits)
    if ((pray.pray || pray.go > 0.75) && (p.does === "drill" || p.does === "shoot" || p.id === "sergeant" || /^(rangeofficer|waiting|quarters|mess|gym|racks|motor|stores)/.test(p.id))) return false;
    return onDuty(p, hour);
  }
  private fill(you: THREE.Vector3): void {
    const { o } = this, hour = o.hour() % 24, pray = prayerPull(hour), most = o.mobile ? 9 : 18, want = this.men.map(m => ({ m, d: Math.hypot((m.e?.x ?? m.x) - you.x, (m.e?.z ?? m.z) - you.z) }));
    for (const { m, d } of want) if (m.e && (d > GONE || !this.wanted(m.p, hour, pray) && (d > 60 || !o.seen(m.e.x, m.e.z)))) this.home(m);
    let n = this.men.reduce((s, m) => s + (m.e ? 1 : 0), 0);
    want.sort((a, b) => a.d - b.d);
    // (full, and somebody nearer's missing: the furthest goes, if he's out of sight)
    const next = want.find(({ m, d }) => !m.e && m.wait <= 0 && d < NEAR && this.wanted(m.p, hour, pray));
    if (next && n >= most) { const last = [...want].reverse().find(q => q.m.e); if (last && last.d > next.d + 25 && !o.seen(last.m.e!.x, last.m.e!.z)) { this.home(last.m); n--; } }
    for (const { m, d } of want) {
      if (m.e) continue;
      if (m.wait > 0) { m.wait -= 0.25; continue; }
      if (n >= most || d > NEAR || !this.wanted(m.p, hour, pray)) continue;
      // (nobody out of the air before your eyes: from far off, or behind you)
      if (d < 3 || d < 75 && o.seen(m.x, m.z) && performance.now() > this.settled) { m.wait = 0.5; continue; }
      if (this.bring(m)) return; else { m.wait = 2; return; }
    }
  }
  /** just come (set down there, or the game's opened there): they may all be there at once */
  private readonly you = new THREE.Vector3(); private settled = 0; private readonly last = new THREE.Vector3(1e9, 0, 0);
  private arrived(): void { this.settled = performance.now() + 9000; for (const m of this.men) m.wait = 0; }

  private look(m: Man): BodyParams {
    const p = personWith(9000 + POSTS.indexOf(m.p) * 31, { dress: m.p.dress }), w = p.look.wear;
    if (w && m.p.slung) { w.figure = { ...w.figure, parts: [...w.figure.parts, "crossbag_m"] }; const s = w.paint.slots; s.trim = { colour: "#544c34", rough: 0.8 }; s.carry = { ...s.carry, colour: "#6d6344", rough: 0.85 }; }
    return p;
  }
  private bring(m: Man): boolean {
    const { o } = this, site = o.clearing?.() ?? null, gone = !!site && m.p.id.length === 3 && m.p.id.slice(0, 2) === site, s = gone ? toWorldUV(...clearSpot(site!, m.p.id[2] === "a" ? 0 : 1)[1] as [number, number]) : null; m.out = gone ? 2 : 0;
    const [x, z] = m.p.up ? [m.x, m.z] : this.clear(s ? s[0] : m.x, s ? s[1] : m.z), e = o.come({ x, z }, m.yaw);
    if (!e) return false;
    const w = e.w; m.e = e; m.leg = 1; m.rest = 2 + Math.random() * 6; m.heed = 0; m.heeded = 99; m.spoke = false;
    if (m.p.up) { o.crowd.place(w, x, z, m.yaw, BASE.y + m.p.up, "same"); e.stand(m.yaw); }
    w.c.wear(this.look(m).look); w.fidget = m.p.does === "guard" ? 0.02 : undefined;
    if (m.p.does === "pray") { w.quiet = "prayer"; w.fidget = 0; }
    if (m.p.rifle) { const b = m.b = new Bearer(w.c, m.p.rifle, POSTS.indexOf(m.p)); b.carry = m.p.slung ? "back" : "ready"; w.layer = { undo: () => b.undo(), apply: dt => b.apply(dt) }; }
    return true;
  }
  /** the nearest place to there with room for a man */
  private clear(x: number, z: number): [number, number] {
    for (let r = 0; r <= 2.4; r += 0.4) for (let k = 0; k < (r ? 8 : 1); k++) { const a = k * Math.PI / 4, X = x + Math.sin(a) * r, Z = z + Math.cos(a) * r; if (this.o.foot.gap(X, Z) > 0.34) return [X, Z]; }
    return [x, z];
  }
  private home(m: Man): void {
    if (m.e?.here) { const w = m.e.w; m.b?.undo(); w.layer = undefined; w.gaze = undefined; w.eyes = undefined; w.quiet = undefined; w.match = undefined; w.fidget = undefined; m.e.leave(); }
    m.e = null; m.b = null; if (m.gun) { this.group.remove(m.gun); m.gun = null; }
  }

  // ---- what they do ----------------------------------------------------------------------------------------
  private go(m: Man, dt: number, you: THREE.Vector3): void {
    if (this.stepClear(m)) return;
    const e = m.e!, w = e.w, { p } = m, d = Math.hypot(e.x - you.x, e.z - you.z), level = Math.abs(w.c.root.position.y - you.y) < 2.5;
    m.heeded += dt;
    if (e.busy) return;
    const gate = p.greets === "gate", reach = gate ? (this.o.driving() ? 16 : 8) : 3.4;
    if (level && p.greets && m.heed <= 0 && m.heeded > (gate ? 45 : 25) && d < reach) { m.heed = gate ? 5 : 3.2; m.heeded = 0; m.spoke = false; const q = Math.atan2(you.x - e.x, you.z - e.z); e.stand(q); w.gaze = new THREE.Vector3(you.x, you.y + 1.5, you.z); }
    if (m.heed > 0) {
      m.heed -= dt; w.gaze?.set(you.x, you.y + 1.5, you.z);
      if (!m.spoke && m.heed < (gate ? 3.9 : 2.6)) {
        m.spoke = true; const h = this.o.hour() % 24, l = p.id === "rangeofficer" ? [BEHIND] : WORDS[p.dress];
        // (one of them at a time, and not each one you pass)
        if (this.said <= 0) { this.said = gate ? 6 : 14; this.o.tell(gate ? (h > 18.4 || h < 5.2 ? NIGHT : HALT[Math.floor(Math.random() * HALT.length)]!) : l[Math.floor(Math.random() * l.length)]!); this.o.crowd.mannersOf(w).speak(2.2); }
        this.o.crowd.mannersOf(w).nod(1);
      }
      if (m.heed <= 0) { w.gaze = undefined; m.rest = Math.max(m.rest, 1.5); if (p.does !== "walk") e.stand(m.yaw); }
    }
    if (m.b) { const up = gate && m.heed > 1.6 ? 1 : 0, k = 1 - Math.exp(-dt * 6); m.b.palm += (up - m.b.palm) * k; m.b.free = m.b.palm; }
    if (m.heed > 0) return;
    if (p.does === "walk" && p.way) {
      if (w.mode === "walk") return;
      // (both of them there before they turn and go on together)
      if ((m.rest -= dt) > 0) return;
      const mate = this.men.find(q => q.p.id === p.with);
      if (mate?.e?.here && (mate.e.w.mode === "walk" || mate.rest > 0.3)) return;
      const to = p.way[m.leg % p.way.length]!, [x, z] = toWorldUV(to[0], to[1]); m.leg++; m.rest = p.stop ?? 8;
      w.match = p.rifle ? 1.22 : 1.38; e.walk({ x, z }, this.o.foot, Math.atan2(x - e.x, z - e.z));
    } else if (p.does === "talk") {
      const mate = this.men.find(q => q.p.id === p.with);
      if (mate?.e?.here && !w.eyes) w.eyes = mate.e.w; else if (!mate?.e?.here) w.eyes = undefined;
      if (mate?.e?.here && this.word <= 0) { this.word = 1.2 + Math.random() * 2.4; const n = this.o.crowd.mannersOf(w); if (!n.busy) { if (Math.random() < 0.55) n.start("talk", 2.6); else if (Math.random() < 0.5) n.nod(); else n.laugh(); } }
    }
  }
  /** A drill at his launcher: he goes out by the way in at a jog, and waits well off till it's over; then he walks back. */
  private stepClear(m: Man): boolean {
    const site = this.o.clearing?.() ?? null, off = !!site && m.p.id.slice(0, 2) === site && m.p.id.length === 3; if (!off && !m.out) return false;
    const e = m.e!, w = e.w; if (e.busy) return true; if (w.gaze) w.gaze = undefined; m.heed = 0; if (m.b) m.b.palm = m.b.free = 0;
    const [gate, spot] = clearSpot(m.p.id.slice(0, 2), m.p.id[2] === "a" ? 0 : 1), g = toWorldUV(gate[0], gate[1]), q0 = BATTERY.find(q => q.name === m.p.id.slice(0, 2))!, b = toWorldUV(q0.u, q0.v);
    const go = (x: number, z: number) => { w.match = off ? 2.5 : 1.35; e.walk({ x, z }, this.o.foot, Math.atan2(x - e.x, z - e.z)); };
    // (1: making for the wall's opening; 2: for the place outside; 3: there; and 4, 5 the same back. No way through just now: he tries again)
    const home = toWorldUV(m.p.u, m.p.v), out = toWorldUV(spot[0], spot[1]), by = (q: readonly [number, number], r: number) => Math.hypot(e.x - q[0], e.z - q[1]) < r, stood = w.mode !== "walk" && (m.rest -= 0.02) <= 0;
    const step = (n: number, q: readonly [number, number]) => { m.out = n; m.rest = 0.6; go(q[0], q[1]); };
    if (off) {
      if (m.out < 1 || m.out > 3) step(1, g); else if (m.out === 1 && by(g, 2.4)) step(2, out); else if (m.out === 1 && stood) step(1, g);
      else if (m.out === 2 && w.mode !== "walk" && by(out, 3)) { m.out = 3; e.stand(Math.atan2(b[0] - e.x, b[1] - e.z)); } else if (m.out === 2 && stood) step(2, out);
    } else if (m.out < 4) step(4, g); else if (m.out === 4 && by(g, 2.4)) step(5, home); else if (m.out === 4 && stood) step(4, g);
    else if (m.out === 5 && w.mode !== "walk" && by(home, 2.6)) { m.out = 0; m.rest = 3; w.match = undefined; e.stand(m.yaw); } else if (m.out === 5 && stood) step(5, home);
    return true;
  }
  /** The squad, marching: each makes for where he ought to be a moment from now, a little quicker if he's behind. */
  private drill(dt: number): void {
    const squad = this.men.filter(m => m.p.does === "drill" && m.e?.here); if (!squad.length) return;
    this.march += dt * 1.36;
    for (const m of squad) {
      const e = m.e!, w = e.w; if (e.busy) continue;
      const [u, v] = squadAt(m.p.n!, this.march), [x, z] = toWorldUV(u, v), t = squadAt(m.p.n!, this.march + 6);
      const dx = x - e.x, dz = z - e.z, [fu, fv] = [t[0] - u, t[1] - v], l = Math.hypot(fu, fv) || 1, F = toWorldUV(u + fu / l, v + fv / l), lag = dx * (F[0] - x) + dz * (F[1] - z);
      if ((m.rest -= dt) > 0 && w.mode === "walk") { w.match = THREE.MathUtils.clamp(1.36 + lag * 0.5, 0.6, 2.1); continue; }
      m.rest = 0.7; const way = [2, 4.5, 7, 9.5].map(q => { const s = squadAt(m.p.n!, this.march + q); return toWorldUV(s[0], s[1]); });
      w.match = THREE.MathUtils.clamp(1.36 + lag * 0.5, 0.6, 2.1); this.o.crowd.go(w, way, 0.5, 1);
    }
  }

  /** The rifle range: rifles up by turns; down, all of them, while anybody's past the line. Nobody there ever turns to you with his up. */
  private shoot(dt: number, you: THREE.Vector3): void {
    const line = this.men.filter(m => m.p.does === "shoot" && m.e?.here && m.b); if (!line.length) { this.range.hide(); return; }
    if ((this.look0 -= dt) <= 0) { this.look0 = 0.2; this.past = Shooting.blocked([you]) || Shooting.blocked(this.o.crowd.people.filter(w => !w.away).map(w => w.c.root.position)); }
    else if (!this.past) this.past = Shooting.blocked([you]);
    const was = this.range.stopped, at = (lane: number) => line.find(m => m.p.n === lane);
    this.range.update(dt, this.past, lane => !!at(lane) && !at(lane)!.e!.busy, (lane, tip) => { const b = at(lane)!.b!; if (b.aim < 0.97) return false; tip.set(0, 0.066, 0.56).applyQuaternion(b.turn).add(b.at); return true; });
    if (was !== this.range.stopped && this.men.some(m => m.p.id === "rangeofficer" && m.e?.here) && Math.hypot(you.x - line[0]!.e!.x, you.z - line[0]!.e!.z) < 90) { this.said = 5; this.o.tell(this.range.stopped ? CEASE[Math.floor(Math.random() * 2)]! : CARRY_ON); }
    for (const m of line) {
      const b = m.b!, up = this.range.up === m.p.n && Math.abs(Math.atan2(Math.sin(m.e!.w.heading - m.yaw), Math.cos(m.e!.w.heading - m.yaw))) < 0.25; b.mark = MARKS[m.p.n!]!; b.kick = this.range.kick[m.p.n!]!;
      // (down at once when he's told; up in his own time)
      b.aim = up ? Math.min(1, b.aim + dt / 1.1) : Math.max(0, b.aim - dt / (this.range.stopped ? 0.35 : 0.9));
      m.e!.w.gaze = b.aim > 0.05 ? MARKS[m.p.n!]! : undefined;
    }
  }

  // ---- the rifles ------------------------------------------------------------------------------------------
  private gun(id: RifleId): { fine: THREE.Object3D | null; plain: THREE.Mesh; sling: THREE.Mesh; hung: THREE.Mesh } {
    let g = this.guns.get(id);
    if (!g) {
      const f = FORMS[id], at: number[] = [], ix: number[] = [];
      for (const [x, y, z, a, b, c, , lean = 0] of [...f.grip, ...f.fore, ...f.rest]) { const q = new THREE.BoxGeometry(a * 2, b * 2, c * 2).rotateX(lean).translate(x, y, z), n = at.length / 3, i = q.index!; at.push(...q.attributes.position!.array as Float32Array); for (let k = 0; k < i.count; k++) ix.push(i.getX(k) + n); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); geo.setIndex(ix); geo.computeVertexNormals();
      const dark = new THREE.MeshStandardMaterial({ color: f.plain, roughness: 0.6 }), web = new THREE.MeshStandardMaterial({ color: "#4d4631", roughness: 0.95, side: THREE.DoubleSide }); lit(dark); lit(web);
      g = { fine: null, plain: new THREE.Mesh(geo, dark), sling: new THREE.Mesh(slingOf(id), web), hung: new THREE.Mesh(slingOf(id, true), web) }; this.guns.set(id, g); const mine = g;
      loadRifle(id).then(m => { mine.fine = m; if (this.o.mobile) m.traverse(q => { q.castShadow = false; }); }, e => console.warn("the soldiers' rifle didn't come", id, e));
    }
    return g;
  }
  private carry(m: Man, dt: number, eye: THREE.Vector3): void {
    const b = m.b!, w = m.e!.w, root = w.c.root.position, d = eye.distanceTo(root), g = this.gun(b.id);
    if (d > SEEN) { if (m.gun) m.gun.visible = false; return; }
    // (from further off the crowd leaves its layers be: then it's posed here)
    if (!w.c.resting && d > 29.5) { b.apply(dt); w.c.root.updateMatrixWorld(true); }
    if (!m.gun) {
      const o = m.gun = new THREE.Object3D();
      const plain = g.plain.clone(); plain.name = "plain"; o.add(plain); if (!m.p.slung) { const s = g.sling.clone(); s.name = "sling"; o.add(s); if (m.p.does === "shoot") { const h = g.hung.clone(); h.name = "hung"; o.add(h); } } this.group.add(o);
    }
    if (g.fine && !m.gun.getObjectByName("fine")) { const f = g.fine.clone(); f.name = "fine"; m.gun.add(f); }
    const near = d < PLAIN && !!g.fine; for (const q of m.gun.children) q.visible = q.name === "fine" ? near : q.name === "plain" ? !near : d < 40 && (q.name === "hung") === (b.aim > 0.5);
    m.gun.position.copy(b.at); m.gun.quaternion.copy(b.turn); m.gun.visible = w.c.root.visible && P.copy(b.at).sub(root).lengthSq() < 5;
  }
}

/** a rifle's sling, hanging in a loop from its stock to its front as it's carried at the ready (the rifle's own frame) */
function slingOf(id: RifleId, level = false): THREE.BufferGeometry {
  const [[y0, z0], [y1, z1]] = FORMS[id].sling, N = 22, wide = 0.0135, at: number[] = [], ix: number[] = [], P0: number[][] = [];
  // (which way's down for it: Rifle.ts READY)
  for (let i = 0; i <= N; i++) { const t = i / N, hang = 4 * t * (1 - t) * 0.17; P0.push([-0.02 - 0.03 * Math.sin(t * Math.PI), y0 + (y1 - y0) * t - hang * (level ? 1 : 0.78), z0 + (z1 - z0) * t + hang * (level ? 0 : 0.62)]); }
  P0.forEach((p, i) => { const twist = 0.5 + 0.7 * Math.sin(i / N * Math.PI), c = Math.cos(twist) * wide, s = Math.sin(twist) * wide; at.push(p[0]! - s, p[1]! - c * 0.6, p[2]! - c * 0.6, p[0]! + s, p[1]! + c * 0.6, p[2]! + c * 0.6); if (i) { const k = i * 2; ix.push(k - 2, k - 1, k, k, k - 1, k + 1); } });
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
